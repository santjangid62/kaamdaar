/**
 * Provider matching — the company's dispatch rule, in one place.
 *
 * A request is matched to eligible Pros inside the near ring (3 km), widening
 * to the 5 km ring only when the near ring is empty. Matches are ranked and
 * offered one at a time by the dispatch worker; the worker rechecks availability
 * during the five-minute window. The customer never picks a Pro.
 *
 * The ring is ranked so a well-reviewed, experienced Pro slightly further
 * away can beat a bare-bones one next door — distance dominates, but not
 * absolutely.
 */
import { haversineKm } from "./geo";
import { gridDisk, latLngToCell } from "h3-js";
import { PROVIDER_H3_RESOLUTION } from "./h3";
import type { GeoPoint, Provider } from "./types";

/** Inner ring: "2–3 km around the customer". */
export const NEAR_RING_KM = 3;
/** Outer ring: the widened search when the inner ring is empty. */
export const WIDE_RING_KM = 5;

export type MatchRing = "near" | "wide" | "none";

export interface RankedMatch {
  provider: Provider;
  distanceKm: number;
  /** 0–100, higher is a better match (distance, rating, reviews, experience). */
  score: number;
}

export interface MatchResult {
  matches: RankedMatch[];
  /** Radius actually used for this search (3 or 5). */
  radiusKm: number;
  ring: MatchRing;
}

const WEIGHT_DISTANCE = 40;
const WEIGHT_RATING = 30;
const WEIGHT_REVIEWS = 15;
const WEIGHT_EXPERIENCE = 15;

/** Review volume saturates at this many reviews — beyond it the signal is flat. */
const REVIEWS_FULL = 200;
const EXPERIENCE_FULL = 15;

export function matchScore(provider: Provider, distanceKm: number, radiusKm: number): number {
  const closeness =
    radiusKm <= 0 ? 0 : 1 - Math.min(1, Math.max(0, distanceKm) / radiusKm);
  const rating = Math.min(5, Math.max(0, provider.rating || 0)) / 5;
  const reviews =
    Math.min(REVIEWS_FULL, Math.max(0, provider.reviewCount ?? provider.jobs ?? 0)) /
    REVIEWS_FULL;
  const experience =
    Math.min(EXPERIENCE_FULL, Math.max(0, provider.experience || 0)) / EXPERIENCE_FULL;

  return Number(
    (
      closeness * WEIGHT_DISTANCE +
      rating * WEIGHT_RATING +
      reviews * WEIGHT_REVIEWS +
      experience * WEIGHT_EXPERIENCE
    ).toFixed(2),
  );
}

/**
 * Everyone who should be notified for `serviceId` near `center`.
 *
 * `wideKm` lets a caller tighten the outer ring, never widen it past the
 * company rule.
 */
export function matchProviders(
  providers: Provider[],
  serviceId: string,
  center: GeoPoint | null,
  opts: { nearKm?: number; wideKm?: number } = {},
): MatchResult {
  const nearKm = opts.nearKm ?? NEAR_RING_KM;
  const wideKm = Math.max(nearKm, Math.min(opts.wideKm ?? WIDE_RING_KM, WIDE_RING_KM));

  if (!center || !serviceId) {
    return { matches: [], radiusKm: wideKm, ring: "none" };
  }

  const pool = providers
    .filter((p) => (p.services ?? []).includes(serviceId))
    .map((p) => ({ provider: p, distanceKm: haversineKm(center, p) }))
    .filter((m) => Number.isFinite(m.distanceKm));

  const near = pool.filter((m) => m.distanceKm <= nearKm);
  if (near.length > 0) {
    return rank(near, nearKm, "near");
  }

  const wide = pool.filter((m) => m.distanceKm <= wideKm);
  if (wide.length > 0) {
    return rank(wide, wideKm, "wide");
  }

  // Never notify Pros outside the local 5 km service radius.
  // In particular, do not fall back to the full provider roster across cities.

  return { matches: [], radiusKm: wideKm, ring: "none" };
}

function rank(
  hits: Array<{ provider: Provider; distanceKm: number }>,
  radiusKm: number,
  ring: MatchRing,
): MatchResult {
  return {
    matches: hits
      .map((m) => ({ ...m, score: matchScore(m.provider, m.distanceKm, radiusKm) }))
      .sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm),
    radiusKm,
    ring,
  };
}


/**
 * H3 K-ring discovery followed by exact Haversine policy filtering.
 * K is a hex-grid step, never a kilometre value. Start at K=1 and expand to
 * K=2 when fewer than three service-matching candidates remain.
 */
export function matchProvidersInRings(
  providers: Provider[],
  serviceId: string,
  center: GeoPoint | null,
  eligibleNow?: (provider: Provider) => boolean,
): RankedMatch[] {
  if (!center || !serviceId) return [];

  const originCell = latLngToCell(center.lat, center.lng, PROVIDER_H3_RESOLUTION);
  const serviceProviders = providers.filter((provider) =>
    (provider.services ?? []).includes(serviceId) &&
    Number.isFinite(provider.lat) && Number.isFinite(provider.lng) &&
    provider.lat >= -90 && provider.lat <= 90 &&
    provider.lng >= -180 && provider.lng <= 180
  );

  const collect = (k: number): RankedMatch[] => {
    const cells = new Set(gridDisk(originCell, k));
    const unique = new Map<string, RankedMatch>();
    for (const provider of serviceProviders) {
      // Coordinates are authoritative. Recompute when a legacy provider has
      // no derived cell or carries a cell from a different resolution.
      const cell = provider.h3Resolution === PROVIDER_H3_RESOLUTION && provider.h3Cell
        ? provider.h3Cell
        : latLngToCell(provider.lat, provider.lng, PROVIDER_H3_RESOLUTION);
      if (!cells.has(cell) || unique.has(provider.id)) continue;
      const distanceKm = haversineKm(center, provider);
      if (!Number.isFinite(distanceKm) || distanceKm > WIDE_RING_KM) continue;
      unique.set(provider.id, {
        provider,
        distanceKm,
        score: matchScore(provider, distanceKm, WIDE_RING_KM),
      });
    }
    return [...unique.values()].sort((a, b) =>
      a.distanceKm - b.distanceKm || b.score - a.score
    );
  };

  const firstRing = collect(1);
  const eligibleCount = eligibleNow
    ? firstRing.filter((match) => eligibleNow(match.provider)).length
    : firstRing.length;
  return eligibleCount >= 3 ? firstRing : collect(2);
}
