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
import { providerTierOf, tierMatches } from "./pricing";
import type { GeoPoint, Provider, TierPreference } from "./types";

/** Inner ring: "2–3 km around the customer". */
export const NEAR_RING_KM = 3;
/** Outer ring: the widened search when the inner ring is empty. */
export const WIDE_RING_KM = 5;

export type MatchRing = "near" | "wide" | "none";

export interface RankedMatch {
  provider: Provider;
  distanceKm: number;
  /** Estimated travel minutes at ~25 km/h, used to rank candidates by ETA. */
  etaMinutes: number;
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
      .map((m) => ({ ...m, etaMinutes: Math.max(1, Math.round((m.distanceKm / 25) * 60)), score: matchScore(m.provider, m.distanceKm, radiusKm) }))
      .sort((a, b) => a.etaMinutes - b.etaMinutes || b.score - a.score || a.distanceKm - b.distanceKm),
    radiusKm,
    ring,
  };
}


/**
 * Online services (live classes/sessions) do not depend on distance. Every
 * eligible service provider is ranked by rating, review volume and experience.
 */
export function matchOnlineProviders(
  providers: Provider[],
  serviceId: string,
  preference: TierPreference = "both",
): RankedMatch[] {
  if (!serviceId) return [];
  return providers
    .filter((provider) => (provider.services ?? []).includes(serviceId))
    .filter((provider) => tierMatches(preference, providerTierOf(provider)))
    .map((provider) => ({
      provider,
      distanceKm: 0,
      etaMinutes: 0,
      score: matchScore(provider, 0, 1),
    }))
    .sort((a, b) => (b.provider.rating || 0) - (a.provider.rating || 0) ||
      (b.provider.reviewCount ?? 0) - (a.provider.reviewCount ?? 0) ||
      (b.provider.experience || 0) - (a.provider.experience || 0) ||
      a.provider.id.localeCompare(b.provider.id));
}

/**
 * All eligible service Pros within five kilometres, ordered by nearest ring first.
 * `preference` keeps only the tier the customer asked to notify.
 */
export function matchProvidersInRings(
  providers: Provider[],
  serviceId: string,
  center: GeoPoint | null,
  preference: TierPreference = "both",
): RankedMatch[] {
  if (!center || !serviceId) return [];
  return providers
    .filter((provider) => (provider.services ?? []).includes(serviceId))
    .filter((provider) => tierMatches(preference, providerTierOf(provider)))
    .map((provider) => {
      const distanceKm = haversineKm(center, provider);
      const etaMinutes = Math.max(1, Math.round((distanceKm / 25) * 60));
      return {
        provider,
        distanceKm,
        etaMinutes,
        score: 0,
      };
    })
    .filter((match) => Number.isFinite(match.distanceKm) && match.distanceKm <= WIDE_RING_KM)
    .map((match) => ({
      ...match,
      score: matchScore(match.provider, match.distanceKm, WIDE_RING_KM),
    }))
    .sort((a, b) => a.etaMinutes - b.etaMinutes || a.distanceKm - b.distanceKm || b.score - a.score);
}
