import type { GeoPoint, GeoResult } from "./types";

export const DEFAULT_RADIUS_KM = 3; // "around 2-3 km"

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

type Fix = { lat: number; lng: number; accuracy: number };

/** One geolocation request. Preserve browser error codes for useful recovery guidance. */
function requestFix(opts: PositionOptions): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("position-unavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? 9999,
        }),
      (error) => {
        if (error.code === error.PERMISSION_DENIED) reject(new Error("permission-denied"));
        else if (error.code === error.TIMEOUT) reject(new Error("timeout"));
        else reject(new Error("position-unavailable"));
      },
      opts,
    );
  });
}

/**
 * Collect live updates from the browser location provider rather than making
 * several immediately-resolved getCurrentPosition calls (which can repeat the
 * same cached Wi-Fi/IP estimate). Only accept a high-confidence fix.
 *
 * Desktop browsers without a real location source may not be able to provide
 * this accuracy; in that case we fail closed instead of showing a false area.
 */
export async function browserLocation(): Promise<GeoPoint> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new Error("position-unavailable");
  }

  // Use two sequential one-shot requests instead of watchPosition + a
  // competing timer. On Windows/macOS desktop browsers the high-accuracy
  // provider can time out; the old equal-length timer could reject first and
  // prevent the lower-power Wi-Fi lookup from ever completing.
  let highAccuracyError: Error | null = null;
  try {
    const precise = await requestFix({
      enableHighAccuracy: true,
      timeout: 15_000,
      maximumAge: 0,
    });
    if (precise.accuracy <= 1000) {
      return { lat: precise.lat, lng: precise.lng, accuracy: precise.accuracy };
    }
    highAccuracyError = new Error("low-accuracy");
  } catch (error) {
    const code = error instanceof Error ? error.message : "position-unavailable";
    if (code === "permission-denied") throw error;
    highAccuracyError = error instanceof Error ? error : new Error(code);
  }

  // Browser/OS Wi-Fi positioning is often the only source available on
  // laptops and desktops. Give it its own full timeout and allow cached
  // readings from the OS, but never accept a coarse IP-level estimate.
  try {
    const fallback = await requestFix({
      enableHighAccuracy: false,
      timeout: 20_000,
      maximumAge: 30_000,
    });
    if (fallback.accuracy <= 1000) {
      return { lat: fallback.lat, lng: fallback.lng, accuracy: fallback.accuracy };
    }
    throw new Error("low-accuracy");
  } catch (error) {
    const code = error instanceof Error ? error.message : "position-unavailable";
    if (code === "permission-denied") throw error;
    if (code === "low-accuracy" || highAccuracyError?.message === "low-accuracy") {
      throw new Error("low-accuracy");
    }
    if (code === "timeout" && highAccuracyError?.message === "timeout") {
      throw new Error("timeout");
    }
    throw new Error("position-unavailable");
  }
}

/** Reverse geocode to a readable label. Falls back gracefully when offline/blocked. */
export async function reverseGeocode(point: GeoPoint): Promise<GeoResult> {
  // Prefer Google Maps reverse geocoding through a server endpoint so the key
  // stays private. Fall back gracefully when Google is not configured.
  try {
    const res = await fetch(`/api/geocode?lat=${point.lat}&lng=${point.lng}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { label?: string; city?: string; state?: string; area?: string; locality?: string; pincode?: string };
      if (data.label) return { ...point, label: data.label, city: data.city ?? "", state: data.state, area: data.area ?? data.locality, pincode: data.pincode };
    }
  } catch { /* use fallback geocoder */ }
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${point.lat}&lon=${point.lng}&zoom=18&addressdetails=1&accept-language=en`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`geocode ${res.status}`);
    const data = (await res.json()) as { address?: Record<string, string>; name?: string; display_name?: string };
    const a = data.address ?? {};
    const locality = a.suburb || a.neighbourhood || a.quarter || a.residential || a.village || a.town || a.city_district || a.city || data.name || "";
    const city = a.city || a.town || a.village || a.state_district || a.state || "";
    const state = a.state || "";
    const area = locality || "";
    const pincode = a.postcode || "";
    const label = [locality, city].filter(Boolean).join(", ") || data.display_name || "Current location";
    return { ...point, label, city, state, area, pincode };
  } catch {
    return { ...point, label: "Current location", city: "" };
  }
}

export interface CityCluster {
  name: string;
  lat: number;
  lng: number;
}

/** Demo city centres used to seed service providers. */
export const CITY_CLUSTERS: CityCluster[] = [
  { name: "Gurugram", lat: 28.4595, lng: 77.0266 },
  { name: "Delhi", lat: 28.6315, lng: 77.2167 },
  { name: "Noida", lat: 28.5355, lng: 77.391 },
  { name: "Mumbai", lat: 19.1136, lng: 72.8697 },
  { name: "Bengaluru", lat: 12.9352, lng: 77.6245 },
  { name: "Pune", lat: 18.559, lng: 73.7868 },
  { name: "Hyderabad", lat: 17.4401, lng: 78.3489 },
];

export function nearestCluster(point: GeoPoint): CityCluster {
  let best = CITY_CLUSTERS[0];
  let bestDist = Infinity;
  for (const c of CITY_CLUSTERS) {
    const d = haversineKm(point, c);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}
