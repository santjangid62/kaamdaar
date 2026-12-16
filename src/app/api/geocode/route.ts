import { NextResponse } from "next/server";
import { nearestPostalLocation, usingMongo } from "../../../server/db";
import { checkRateLimit, clientIp } from "../../../server/security";

type GeoPayload = Record<string, unknown>;
type GeoCacheEntry = { payload: GeoPayload; status: number; expiresAt: number };
const CACHE_TTL_MS = 10 * 60_000;
const FAILURE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 1000;
const geoCache = new Map<string, GeoCacheEntry>();

function remember(key: string, payload: GeoPayload, status: number, ttlMs: number): void {
  if (geoCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = geoCache.keys().next().value;
    if (oldest !== undefined) geoCache.delete(oldest);
  }
  geoCache.set(key, { payload, status, expiresAt: Date.now() + ttlMs });
}

async function resolveLocation(lat: number, lng: number): Promise<{ payload: GeoPayload; status: number; cacheMs: number }> {
  // The phone/browser GPS fix remains the source of truth. Postal coordinates
  // are used only to identify a nearby post-office locality and PIN code.
  try {
    const postal = await nearestPostalLocation(lat, lng, 2000);
    if (postal) {
      const locality = postal.locality.replace(/\s+(B\.O\.|S\.O\.|H\.O\.)$/i, "").trim();
      const label = [locality, postal.district].filter(Boolean).join(", ");
      return {
        status: 200,
        cacheMs: CACHE_TTL_MS,
        payload: {
          label, locality, city: postal.district, district: postal.district,
          state: postal.state, pincode: postal.pinCode, source: "india-post",
          postalDistanceMeters: Math.round(postal.distanceMeters),
          coordinates: { latitude: lat, longitude: lng },
          postalOfficeCoordinates: { latitude: postal.latitude, longitude: postal.longitude },
          gpsIsPostalCentroid: false,
        },
      };
    }
  } catch {
    // A missing collection/index or temporary Atlas outage must not prevent
    // the OSM fallback from returning a usable locality label.
  }

  // Fallback: OpenStreetMap Nominatim reverse geocoding. The postal dataset is
  // preferred; OSM is used only when no nearby postal record is available.
  try {
    const osmUrl = new URL("https://nominatim.openstreetmap.org/reverse");
    osmUrl.searchParams.set("format", "jsonv2");
    osmUrl.searchParams.set("lat", String(lat));
    osmUrl.searchParams.set("lon", String(lng));
    osmUrl.searchParams.set("zoom", "18");
    osmUrl.searchParams.set("addressdetails", "1");
    osmUrl.searchParams.set("accept-language", "en");
    const response = await fetch(osmUrl, {
      cache: "no-store",
      headers: { Accept: "application/json", "User-Agent": "Kaamdaar/1.0 (location lookup)" },
    });
    if (!response.ok) throw new Error("OSM reverse geocoding failed");
    const data = await response.json() as {
      display_name?: string;
      address?: Record<string, string>;
      name?: string;
    };
    const a = data.address ?? {};
    const locality = a.suburb || a.neighbourhood || a.quarter || a.residential || a.village || a.town || a.city_district || a.city || data.name || "";
    const district = a.state_district || a.county || "";
    const city = a.city || a.town || a.village || district || a.state || "";
    const pincode = a.postcode || "";
    const label = [locality, city].filter(Boolean).join(", ") || data.display_name || "Current location";
    return {
      status: 200,
      cacheMs: CACHE_TTL_MS,
      payload: {
        label, locality, city, district, state: a.state || "", pincode,
        source: "openstreetmap", coordinates: { latitude: lat, longitude: lng },
        gpsIsPostalCentroid: false,
      },
    };
  } catch {
    return {
      status: 200,
      cacheMs: FAILURE_TTL_MS,
      payload: {
        label: "Current location", city: "", pincode: "", source: "coordinates-only",
        coordinates: { latitude: lat, longitude: lng }, gpsIsPostalCentroid: false,
        warning: usingMongo() ? "Postal lookup unavailable and OSM fallback failed" : "Postal database is not connected",
      },
    };
  }
}

export async function GET(request: Request) {
  const limit = checkRateLimit(`geocode:${clientIp(request)}`, 60, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many location lookups. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return NextResponse.json({ error: "Valid latitude and longitude are required" }, { status: 422 });
  }

  // Rounded to ~11 m so nearby repeats share one lookup instead of hitting the DB/OSM.
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = geoCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return NextResponse.json(hit.payload, {
      status: hit.status,
      headers: { "Cache-Control": "private, max-age=60" },
    });
  }
  const result = await resolveLocation(lat, lng);
  remember(cacheKey, result.payload, result.status, result.cacheMs);
  return NextResponse.json(result.payload, {
    status: result.status,
    headers: { "Cache-Control": "private, max-age=60" },
  });
}
