/** Central service-area lookup used by web, apps and the booking API. */
import { all, ready } from "./db";
import { haversineKm } from "../lib/geo";
import type { ServiceArea } from "../lib/types";

export const SERVICE_UNAVAILABLE_MESSAGE =
  "Our Services are not available in your Area right now. Sorry, we will be back here soon.";

const CACHE_MS = 10_000;
let areaCache: { value: ServiceArea[]; at: number } | null = null;

export function clearServiceAreaCache(): void {
  areaCache = null;
}

export async function getServiceAreas(includeInactive = false): Promise<ServiceArea[]> {
  await ready();
  const now = Date.now();
  if (!includeInactive && areaCache && now - areaCache.at < CACHE_MS) return areaCache.value;
  const rows = await all<ServiceArea>("serviceAreas");
  const active = rows.filter((a) => a.active !== false);
  if (!includeInactive) areaCache = { value: active, at: now };
  return includeInactive ? rows : active;
}

export interface ServicePoint {
  lat?: number;
  lng?: number;
  city?: string;
  state?: string;
  district?: string;
  pincode?: string;
  area?: string;
}

function norm(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

/** True when the point or address matches at least one active service area. */
export async function isPointServiceable(point: ServicePoint): Promise<boolean> {
  const areas = await getServiceAreas();
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (hasPoint) {
    for (const area of areas) {
      const aLat = Number(area.lat);
      const aLng = Number(area.lng);
      if (Number.isFinite(aLat) && Number.isFinite(aLng) && (aLat !== 0 || aLng !== 0)) {
        const radius = Number(area.radiusKm) > 0 ? Number(area.radiusKm) : 50;
        if (haversineKm({ lat, lng }, { lat: aLat, lng: aLng }) <= radius) return true;
      }
    }
  }
  // Text fallback: PIN, locality, district/city and state must agree where given.
  const pin = norm(point.pincode);
  const locality = norm(point.area);
  const city = norm(point.city || point.district);
  const state = norm(point.state);
  if (!pin && !locality && !city && !state) return false;
  for (const area of areas) {
    if (norm(area.country) && norm(area.country) !== "india" && norm(area.country) !== "in") {
      // Ignore non-India areas for Indian GPS fallback unless they match by text.
    }
    if (norm(area.pincode)) {
      if (pin && norm(area.pincode) === pin) return true;
      continue;
    }
    if (norm(area.locality)) {
      if (locality && norm(area.locality) === locality && (!city || !area.city || norm(area.city) === city)) return true;
      continue;
    }
    if (norm(area.city) || norm(area.district)) {
      const areaCity = norm(area.city || area.district);
      if (city && areaCity === city && (!state || !area.state || norm(area.state) === state)) return true;
      continue;
    }
    if (norm(area.state)) {
      if (state && norm(area.state) === state) return true;
    }
  }
  return false;
}
