/**
 * Premium vs Regular pricing.
 *
 * Every service has a base `price` (Regular Pros). Admin can set a
 * `premiumPrice` for branded Premium Pros. The booking pays the price of the
 * tier it targets; a "both" booking starts at the base price and is re-priced
 * when a Premium Pro accepts.
 */
import type { Provider, ProviderTier, Service, TierPreference } from "./types";

export function providerTierOf(provider: Pick<Provider, "tier">): ProviderTier {
  return provider.tier === "premium" ? "premium" : "regular";
}

/** True when a Pro of `tier` may receive a booking with this preference. */
export function tierMatches(preference: TierPreference | undefined, tier: ProviderTier): boolean {
  const pref = preference ?? "both";
  return pref === "both" || pref === tier;
}

/** Price one service charges for a given Pro tier. */
export function priceForTier(service: Pick<Service, "price" | "premiumPrice">, tier: ProviderTier): number {
  const base = Math.max(0, Number(service.price) || 0);
  if (tier !== "premium") return base;
  const premium = Number(service.premiumPrice);
  return Number.isFinite(premium) && premium > 0 ? premium : base;
}

/** Total for a set of services at one tier. */
export function amountForTier(
  services: Array<Pick<Service, "price" | "premiumPrice">>,
  tier: ProviderTier,
): number {
  return services.reduce((sum, service) => sum + priceForTier(service, tier), 0);
}
