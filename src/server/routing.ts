import type { GeoPoint } from "../lib/types";

type OsrmRouteResponse = {
  code?: string;
  routes?: Array<{ duration?: number; distance?: number }>;
};

/**
 * Optional OSRM road ETA. Returns null on missing configuration, timeout or
 * routing failure so callers can use the existing safe estimate as fallback.
 */
export async function getOsrmRouteEtaMinutes(
  origin: GeoPoint,
  destination: GeoPoint,
): Promise<number | null> {
  const base = process.env.OSRM_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base) return null;
  if (![origin.lat, origin.lng, destination.lat, destination.lng].every(Number.isFinite)) return null;

  const coordinates = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  const url = `${base}/route/v1/driving/${coordinates}?overview=false&alternatives=false&steps=false`;
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = await response.json() as OsrmRouteResponse;
    const seconds = data.code === "Ok" ? Number(data.routes?.[0]?.duration) : NaN;
    if (!Number.isFinite(seconds) || seconds <= 0) return null;
    return Math.max(1, Math.ceil(seconds / 60));
  } catch {
    return null;
  }
}

type OsrmTableResponse = {
  code?: string;
  durations?: Array<Array<number | null>>;
  distances?: Array<Array<number | null>>;
};

/**
 * One OSRM Table request for one customer origin and multiple provider
 * destinations. Returns road ETA by provider index; null means fallback.
 */
export async function getOsrmTableEtasMinutes(
  origin: GeoPoint,
  destinations: GeoPoint[],
): Promise<Array<number | null> | null> {
  const base = process.env.OSRM_BASE_URL?.trim().replace(/\\/$/, "");
  if (!base || destinations.length === 0 || destinations.length > 50) return null;
  const all = [origin, ...destinations];
  if (!all.every((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    p.lat >= -90 && p.lat <= 90 && p.lng >= -180 && p.lng <= 180)) return null;
  const coordinates = all.map((p) => `${p.lng},${p.lat}`).join(";");
  const destinationIndexes = destinations.map((_, index) => index + 1).join(";");
  const url = `${base}/table/v1/driving/${coordinates}?sources=0&destinations=${destinationIndexes}&annotations=duration,distance`;
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = await response.json() as OsrmTableResponse;
    if (data.code !== "Ok" || !Array.isArray(data.durations?.[0])) return null;
    return destinations.map((_, index) => {
      const seconds = Number(data.durations?.[0]?.[index]);
      return Number.isFinite(seconds) && seconds > 0 ? Math.max(1, Math.ceil(seconds / 60)) : null;
    });
  } catch {
    return null;
  }
}

/** Handbook's illustrative 40/25/20/15 score; tune only from measured outcomes. */
export function dispatchCandidateScore(input: {
  etaMinutes: number;
  distanceKm: number;
  rating: number;
  reviewCount: number;
  locationFresh: boolean;
}): number {
  const etaScore = 100 / (1 + Math.max(0, input.etaMinutes) / 15);
  const distanceScore = Math.max(0, 100 * (1 - Math.max(0, input.distanceKm) / 5));
  const qualityScore = Math.max(0, Math.min(100, input.rating / 5 * 70 +
    Math.min(1, Math.max(0, input.reviewCount) / 100) * 30));
  const availabilityScore = input.locationFresh ? 100 : 0;
  return Number((0.40 * etaScore + 0.25 * distanceScore +
    0.20 * qualityScore + 0.15 * availabilityScore).toFixed(2));
}

type GoogleRoutesResponse = {
  routes?: Array<{ duration?: string; distanceMeters?: number }>;
};

/** Optional traffic-aware Google Routes fallback; disabled without an explicit API key. */
export async function getGoogleTrafficEtaMinutes(
  origin: GeoPoint,
  destination: GeoPoint,
): Promise<number | null> {
  const key = process.env.GOOGLE_MAPS_ROUTES_API_KEY?.trim();
  if (!key || ![origin.lat, origin.lng, destination.lat, destination.lng].every(Number.isFinite)) return null;
  try {
    const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "routes.duration",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
      }),
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = await response.json() as GoogleRoutesResponse;
    const seconds = Number(String(data.routes?.[0]?.duration ?? "").replace(/s$/, ""));
    return Number.isFinite(seconds) && seconds > 0 ? Math.max(1, Math.ceil(seconds / 60)) : null;
  } catch {
    return null;
  }
}

/** OSRM baseline first; Google traffic-aware ETA is an opt-in fallback. */
export async function getHybridRoadEtaMinutes(
  origin: GeoPoint,
  destination: GeoPoint,
): Promise<number | null> {
  return await getOsrmRouteEtaMinutes(origin, destination) ??
    await getGoogleTrafficEtaMinutes(origin, destination);
}
