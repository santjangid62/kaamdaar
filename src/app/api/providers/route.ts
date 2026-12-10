/**
 * GET /api/providers[?serviceId=…&lat=…&lng=…&radiusKm=…]
 *
 * With a service and a point this is the dispatch search: everyone who serves
 * `serviceId` inside 3 km, or — when that ring is empty — inside the widened
 * 5 km ring. Results are ranked by distance, rating, review volume and
 * experience (see lib/match), so the customer never chooses a Pro and the
 * Provider app can offer the job to every notified Pro at once.
 *
 * Without them it returns the full roster (used by the app shell for
 * areas/assistant context). Admin manages the rows; the customer site only
 * reads them here.
 */
import { NextResponse } from "next/server";
import { all, ready } from "../../../server/db";
import { minWallet } from "../../../server/settings";
import { isInsideConfiguredServiceArea, serviceAreaPolygonEnforcementEnabled } from "../../../server/service-areas";
import { haversineKm } from "../../../lib/geo";
import { matchProviders, NEAR_RING_KM, WIDE_RING_KM } from "../../../lib/match";
import { isInsideJaipur } from "../../../lib/areas";
import type { Provider } from "../../../lib/types";

// live DB read — never part of the prerendered shell
export const instant = false;

export async function GET(req: Request) {
  await ready();
  const url = new URL(req.url);
  const serviceId = url.searchParams.get("serviceId") ?? "";
  const serviceIds = (url.searchParams.get("serviceIds") ?? "")
    .split(",").map((id) => id.trim()).filter(Boolean).slice(0, 150);
  const latRaw = url.searchParams.get("lat");
  const lngRaw = url.searchParams.get("lng");
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  const radiusRaw = Number(url.searchParams.get("radiusKm") ?? "");

  // NB: Number(null) === 0 — an absent param must not be mistaken for (0, 0)
  const hasPoint =
    latRaw !== null && lngRaw !== null && Number.isFinite(lat) && Number.isFinite(lng);

  // The public coverage roster is independent of dispatch eligibility. Return it
  // before reading bookings and wallets: those collections are only needed for live
  // matching and would otherwise add two full database reads to every page load.
  if (!serviceId && !hasPoint) {
    const providerRows = await all<Provider & { kycStatus?: string; activeBookingId?: string }>("providers");
    const coverageRoster = providerRows
      .filter((provider) => isInsideJaipur(provider))
      .filter((provider) => Number.isFinite(provider.lat) && Number.isFinite(provider.lng));
    return NextResponse.json(
      { providers: coverageRoster, radiusKm: null, ring: null, serviceCity: "Jaipur" },
      { headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40" } },
    );
  }

  const [providerRows, bookingRows, walletRows] = await Promise.all([
    all<Provider & { kycStatus?: string; activeBookingId?: string; locationUpdatedAt?: number }>("providers"),
    all<{ providerId: string; status: string }>("bookings"),
    all<{ providerId: string; balance?: number }>("wallets"),
  ]);
  const minimumWallet = await minWallet();
  const busyIds = new Set(bookingRows
    .filter((booking) => ["accepted", "enroute", "arrived", "in_progress"].includes(booking.status))
    .map((booking) => booking.providerId)
    .filter(Boolean));
  // Keep the nearby count identical to POST /api/bookings dispatch eligibility.
  // A Pro without the required wallet balance must not be shown as notifiable.
  const providers = providerRows
    .filter((provider) => isInsideJaipur(provider))
    .filter((provider) => provider.verified === true && provider.availabilityStatus === "available")
    .filter((provider) => !provider.activeBookingId && !busyIds.has(provider.id))
    .filter((provider) =>
      (!serviceId && serviceIds.length === 0) || !hasPoint ||
      (walletRows.find((wallet) => wallet.providerId === provider.id)?.balance ?? 0) >= minimumWallet
    );

  // Catalogue counters represent the live platform-wide roster, not the
  // customer's 5 km dispatch radius. This keeps every service discoverable
  // even when no matching Pro is nearby; POST /api/bookings still dispatches
  // only to eligible matching Pros inside the configured 5 km radius.
  if (serviceIds.length > 0) {
    if (hasPoint && serviceAreaPolygonEnforcementEnabled() &&
        !await isInsideConfiguredServiceArea({ lat, lng })) {
      const serviceCounts = Object.fromEntries(serviceIds.map((id) => [id, 0]));
      return NextResponse.json({ serviceCounts, radiusKm: null, countScope: "platform", serviceCity: "Jaipur" });
    }
    const platformAvailable = providerRows
      .filter((provider) => isInsideJaipur(provider))
      .filter((provider) => provider.verified === true && provider.availabilityStatus === "available")
      .filter((provider) => !provider.activeBookingId && !busyIds.has(provider.id))
      .filter((provider) => Number.isFinite(provider.lat) && Number.isFinite(provider.lng))
      .filter((provider) => hasPoint && haversineKm({ lat, lng }, provider) <= WIDE_RING_KM)
      .filter((provider) => provider.locationUpdatedAt != null && Date.now() - provider.locationUpdatedAt <= 2 * 60_000)
      .filter((provider) =>
        (walletRows.find((wallet) => wallet.providerId === provider.id)?.balance ?? 0) >= minimumWallet
      );
    const serviceCounts = Object.fromEntries(serviceIds.map((id) => [
      id,
      platformAvailable.filter((provider) => (provider.services ?? []).includes(id)).length,
    ]));
    return NextResponse.json({ serviceCounts, radiusKm: null, countScope: "platform", serviceCity: "Jaipur" });
  }

  if (hasPoint && !isInsideJaipur({ lat, lng })) {
    return NextResponse.json({
      providers: [],
      radiusKm: WIDE_RING_KM,
      ring: "none",
      serviceCity: "Jaipur",
      error: "Kaamdaar is currently available in Jaipur only.",
    });
  }
  if (hasPoint && serviceAreaPolygonEnforcementEnabled() &&
      !await isInsideConfiguredServiceArea({ lat, lng }, serviceId || undefined)) {
    return NextResponse.json({
      providers: [],
      radiusKm: WIDE_RING_KM,
      ring: "none",
      serviceCity: "Jaipur",
      error: "No active service-area polygon covers this location.",
    });
  }

  if (!serviceId) {
    const cap = Number.isFinite(radiusRaw) ? radiusRaw : WIDE_RING_KM;
    const hits = providers
      .map((p) => ({ provider: p, distanceKm: hasPoint ? haversineKm({ lat, lng }, p) : undefined }))
      .filter((r) => !hasPoint || (r.distanceKm ?? 0) <= cap)
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
    return NextResponse.json({ providers: hits, radiusKm: hasPoint ? cap : null, ring: null });
  }

  if (!hasPoint) {
    // no origin yet — the whole roster that serves this service
    const roster = providers.filter((p) => (p.services ?? []).includes(serviceId));
    return NextResponse.json({
      providers: roster.map((provider) => ({ provider })),
      radiusKm: null,
      ring: null,
    });
  }

  // NB: an absent radiusKm parses to 0 — passing that through would clamp the
  // widened ring back to the near ring, so only a real request tightens it.
  const wideOverride =
    Number.isFinite(radiusRaw) && radiusRaw > 0 ? radiusRaw : undefined;
  const match = matchProviders(providers, serviceId, { lat, lng }, { wideKm: wideOverride });

  return NextResponse.json({
    providers: match.matches.map((m) => ({
      provider: m.provider,
      distanceKm: m.distanceKm,
      score: m.score,
    })),
    radiusKm: match.radiusKm,
    ring: match.ring,
    nearRadiusKm: NEAR_RING_KM,
    wideRadiusKm: WIDE_RING_KM,
  });
}
