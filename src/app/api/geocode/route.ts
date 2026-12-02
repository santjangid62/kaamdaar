import { NextResponse } from "next/server";
import { nearestPostalLocation, ready } from "../../../server/db";

type GeocodeResult = { label: string; city: string; pincode?: string; source: string };
const cache = new Map<string, { at: number; value: GeocodeResult }>();

function validCoordinates(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!validCoordinates(lat, lng)) {
    return NextResponse.json({ error: "Valid latitude and longitude are required" }, { status: 422 });
  }

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < 10 * 60_000) {
    return NextResponse.json(cached.value);
  }

  await ready();

  // Prefer the local postal database. These are post-office/locality coordinates,
  // not rooftop-level geocodes, so the UI should treat the label as an area hint.
  try {
    const postal = await nearestPostalLocation(lat, lng, 10_000);
    if (postal) {
      const locality = postal.locality.replace(/\\s+(B\\.O\\.|S\\.O\\.|H\\.O\\.)$/i, "").trim();
      const label = [locality, postal.district, postal.state, postal.pinCode].filter(Boolean).join(", ");
      const value: GeocodeResult = {
        label: label || "Nearby postal area",
        city: postal.district || postal.state || "",
        pincode: postal.pinCode,
        source: "postal_database",
      };
      cache.set(cacheKey, { at: Date.now(), value });
      return NextResponse.json(value);
    }
  } catch (error) {
    console.error("[geocode] postal lookup unavailable", error);
  }

  // OpenStreetMap Nominatim is a fallback for street-level labels when the
  // postal dataset has no nearby coordinate. This is not called for GPS pings.
  try {
    const reverseUrl = new URL("https://nominatim.openstreetmap.org/reverse");
    reverseUrl.searchParams.set("format", "jsonv2");
    reverseUrl.searchParams.set("lat", String(lat));
    reverseUrl.searchParams.set("lon", String(lng));
    reverseUrl.searchParams.set("zoom", "18");
    reverseUrl.searchParams.set("addressdetails", "1");
    reverseUrl.searchParams.set("accept-language", "en");
    const response = await fetch(reverseUrl, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "User-Agent": "Kaamdaar/1.0 (https://kaamdaar-seven.vercel.app)",
      },
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) throw new Error(`Nominatim returned ${response.status}`);
    const data = await response.json() as {
      address?: Record<string, string>;
      name?: string;
      display_name?: string;
    };
    const a = data.address ?? {};
    const locality = a.suburb || a.neighbourhood || a.quarter || a.residential ||
      a.village || a.town || a.city_district || a.city || data.name || "";
    const city = a.city || a.town || a.village || a.state_district || a.state || "";
    const pincode = a.postcode || "";
    const street = [a.house_number, a.road].filter(Boolean).join(" ");
    const value: GeocodeResult = {
      label: [street, locality, city, pincode].filter(Boolean).join(", ") ||
        data.display_name || "Current location",
      city,
      ...(pincode ? { pincode } : {}),
      source: "openstreetmap",
    };
    cache.set(cacheKey, { at: Date.now(), value });
    return NextResponse.json(value);
  } catch (error) {
    console.error("[geocode] OSM reverse lookup unavailable", error);
    return NextResponse.json({
      label: "Current location",
      city: "",
      source: "coordinates",
    });
  }
}
