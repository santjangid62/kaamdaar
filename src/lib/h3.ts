import { latLngToCell, gridDisk, cellToLatLng } from "h3-js";

/** H3 resolution used for Kaamdaar dispatch and aggregation. */
export const H3_RESOLUTION = 8;

/** Convert a lat/lng point to its H3 cell at the operational resolution. */
export function h3Cell(lat: number, lng: number, resolution = H3_RESOLUTION): string {
  return latLngToCell(lat, lng, resolution);
}

/** Origin cell plus its k-ring neighbors (k grid steps, not kilometres). */
export function h3Ring(lat: number, lng: number, k: number, resolution = H3_RESOLUTION): string[] {
  return gridDisk(h3Cell(lat, lng, resolution), k);
}

/** Centre point of an H3 cell, for display and reverse lookups. */
export function h3Center(cell: string): { lat: number; lng: number } {
  const [lat, lng] = cellToLatLng(cell);
  return { lat, lng };
}

/** Safe variant that returns null on invalid input. */
export function tryH3Cell(lat: number, lng: number, resolution = H3_RESOLUTION): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  try {
    return latLngToCell(lat, lng, resolution);
  } catch {
    return null;
  }
}