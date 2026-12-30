/**
 * Provider inactivity rule: a Pro who has not completed any service in the
 * last 60 days is temporarily suspended and stops receiving new job offers.
 * The account is checked lazily when the Pro opens the app or toggles
 * availability, so no separate cron job is needed.
 */
import { all, patch } from "./db";
import type { Booking, Provider } from "../lib/types";

export const PROVIDER_INACTIVITY_DAYS = 60;
export const DAY_MS = 24 * 60 * 60 * 1000;

type ProviderRow = Provider & {
  createdAt?: number;
  qrIssuedAt?: number;
  suspendedAt?: number;
  suspensionReason?: string;
  lastServiceAt?: number;
};

export function isProviderSuspended(provider: Pick<Provider, "status"> | null | undefined): boolean {
  return provider?.status === "suspended";
}

/** Suspend the provider when the last completed service is older than 60 days. */
export async function syncProviderInactivity(provider: ProviderRow): Promise<ProviderRow> {
  if (provider.status === "blocked" || provider.status === "suspended") return provider;
  const now = Date.now();
  const cutoff = now - PROVIDER_INACTIVITY_DAYS * DAY_MS;
  let lastServiceAt = Number(provider.lastServiceAt ?? 0);

  const accountSince = Number(provider.createdAt ?? provider.qrIssuedAt ?? 0);
  if (!lastServiceAt && accountSince > cutoff) {
    // New providers get the full 60-day window from registration.
    return provider;
  }

  if (lastServiceAt <= cutoff) {
    const rows = await all<Booking>("bookings");
    for (const booking of rows) {
      if (booking.providerId !== provider.id) continue;
      if (!["completed", "pending_confirm", "in_progress"].includes(booking.status)) continue;
      const at = Number(booking.completedAt ?? booking.startedAt ?? booking.acceptedAt ?? booking.createdAt ?? 0);
      if (at > lastServiceAt) lastServiceAt = at;
    }
  }

  const reference = lastServiceAt || accountSince;
  if (!reference || reference > cutoff) {
    if (lastServiceAt && lastServiceAt !== Number(provider.lastServiceAt ?? 0)) {
      return (await patch<ProviderRow>("providers", provider.id, { lastServiceAt })) ?? provider;
    }
    return provider;
  }

  const updated = await patch<ProviderRow>("providers", provider.id, {
    status: "suspended",
    availabilityStatus: "offline",
    suspendedAt: now,
    suspensionReason: `No service completed in the last ${PROVIDER_INACTIVITY_DAYS} days`,
    lastServiceAt: lastServiceAt || undefined,
  });
  return updated ?? { ...provider, status: "suspended", availabilityStatus: "offline" };
}

export const PROVIDER_SUSPENDED_MESSAGE =
  "Your account is temporarily suspended because no service was completed in the last 60 days. Please contact Kaamdaar Admin to reactivate your account.";
