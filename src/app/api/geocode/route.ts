import { NextResponse } from "next/server";
import { nearestPostalLocation, usingMongo } from "../../../../server/db";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return NextResponse.json({ error: "Valid latitude and longitude are required" }, { status: 422 });
  }

  // The phone/browser GPS fix remains the source of truth. Postal coordinates
  // are used only to identify a nearby post-office locality and PIN code.
  try {
    const postal = await nearestPostalLocation(lat, lng, 2000);
    if (postal) {
      const locality = postal.locality.replace(/\\s+(B\\.O\\.|S\\.O\\.|H\\.O\\.)$/i, "").trim();
      const label = [locality, postal.district, postal.state, postal.pinCode].filter(Boolean).join(", ");
      return NextResponse.json({
        label, locality, city: postal.district, district: postal.district,
        state: postal.state, pincode: postal.pinCode, source: "india-post",
        postalDistanceMeters: Math.round(postal.distanceMeters),
        coordinates: { latitude: lat, longitude: lng },
        postalOfficeCoordinates: { latitude: postal.latitude, longitude: postal.longitude },
        gpsIsPostalCentroid: false,
      }, { headers: { "Cache-Control": "no-store" } });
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
    const street = [a.house_number, a.road].filter(Boolean).join(" ");
    const label = [street, locality, city, pincode].filter(Boolean).join(", ") || data.display_name || "Current location";
    return NextResponse.json({
      label, locality, city, district, state: a.state || "", pincode,
      source: "openstreetmap", coordinates: { latitude: lat, longitude: lng },
      gpsIsPostalCentroid: false,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({
      label: "Current location", city: "", pincode: "", source: "coordinates-only",
      coordinates: { latitude: lat, longitude: lng }, gpsIsPostalCentroid: false,
      warning: usingMongo() ? "Postal lookup unavailable and OSM fallback failed" : "Postal database is not connected",
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
}
