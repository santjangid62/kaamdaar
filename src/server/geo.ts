import { gridDisk, latLngToCell } from "h3-js";
import type { GeoPoint, Provider } from "../lib/types";
import { findProvidersByH3Cells } from "./db";
import { PROVIDER_H3_RESOLUTION } from "../lib/h3";
import { matchProvidersInRings, type RankedMatch } from "../lib/match";

/**
 * Indexed H3 discovery: query K=1 first, then expand to K=2 when fewer than
 * three service-matching providers are found. Legacy rows without H3 fields
 * are included by the DB helper and assigned a cell from their coordinates.
 */
export async function findNearbyProvidersInRings(
  center: GeoPoint,
  serviceId: string,
  eligibleNow?: (provider: Provider) => boolean,
): Promise<RankedMatch[]> {
  const originCell = latLngToCell(center.lat, center.lng, PROVIDER_H3_RESOLUTION);
  const firstCells = gridDisk(originCell, 1);
  let candidates = await findProvidersByH3Cells(firstCells);
  const firstCellSet = new Set(firstCells);
  const firstCount = candidates.filter((provider) => {
    if (!(provider.services ?? []).includes(serviceId) ||
        !Number.isFinite(provider.lat) || !Number.isFinite(provider.lng) ||
        provider.lat < -90 || provider.lat > 90 || provider.lng < -180 || provider.lng > 180) return false;
    const cell = provider.h3Resolution === PROVIDER_H3_RESOLUTION && provider.h3Cell
      ? provider.h3Cell
      : latLngToCell(provider.lat, provider.lng, PROVIDER_H3_RESOLUTION);
    return firstCellSet.has(cell) && (!eligibleNow || eligibleNow(provider));
  }).length;

  if (firstCount < 3) {
    const secondCells = gridDisk(originCell, 2);
    candidates = await findProvidersByH3Cells(secondCells);
  }
  return matchProvidersInRings(candidates, serviceId, center, eligibleNow);
}
