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
  const base = process.env.OSRM_BASE_URL?.trim().replace(/\\/$/, "");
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
