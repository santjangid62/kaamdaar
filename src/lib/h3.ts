import { latLngToCell } from "h3-js";
import type { GeoPoint } from "./types";

/** Kaamdaar's initial H3 grid choice from the Advanced Booking Engine handbook. */
export const PROVIDER_H3_RESOLUTION = 8;

export function h3CellForPoint(point: GeoPoint): string {
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng) ||
      point.lat < -90 || point.lat > 90 || point.lng < -180 || point.lng > 180) {
    throw new Error("Invalid coordinates for H3 indexing");
  }
  return latLngToCell(point.lat, point.lng, PROVIDER_H3_RESOLUTION);
}
