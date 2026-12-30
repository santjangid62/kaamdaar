import { all, claimDispatchAdvance, get, insert, uid } from "./db";
import type { Booking, Provider } from "../lib/types";
import { appendEvents, newEvent } from "./events";
import { cancelProviderJobOffer, notifyCustomerPush, sendProviderJobMissed, sendProviderJobOffer } from "./fcm";
import { haversineKm } from "../lib/geo";
import { providerTierOf, tierMatches } from "../lib/pricing";
import { inc } from "./metrics";
import { minWallet } from "./settings";
import { ensureProviderWallet } from "./wallet";
import { refundCancelledBookingRewards } from "./rewards";

const MAX_RADIUS_KM = 5;
const RING_WINDOW_MS = 60_000;
const TOTAL_SEARCH_MS = 5 * 60_000;
const LIVE_LOCATION_MAX_AGE_MS = 2 * 60_000;
// A Pro who comes back online inside the open ring may take a few seconds to
// refresh GPS; accept a slightly older fix for that in-ring re-scan.
const RING_RESCAN_LIVE_MS = 5 * 60_000;

/**
 * Progressive provider dispatch. Each non-empty one-kilometre ring gets up to
 * 60 seconds; empty rings are skipped immediately. The fifth ring remains open
 * until the five-minute deadline. All providers inside the active ring are notified
 * together; first atomic accept wins. Every poll advances the state machine.
 */
export async function advanceProviderDispatch(bookingId: string): Promise<void> {
    for (let attempt = 0; attempt < 6; attempt += 1) {
            const booking = await get<Booking>("bookings", bookingId);
    if (!booking || booking.status !== "dispatched" || booking.providerId || booking.dispatchFailedAt) return;

    const now = Date.now();
    const startedAt = booking.dispatchStartedAt ?? booking.dispatchedAt ?? booking.createdAt;
    const deadline = booking.dispatchDeadlineAt ?? startedAt + TOTAL_SEARCH_MS;
    const expiresAt = booking.offerExpiresAt ?? startedAt;

    // Online services (live classes) are not location based. One broadcast goes
    // to every eligible provider and the first accept wins until the deadline.
    if (booking.deliveryMode === "online") {
      const providers = await all<Provider & {
        fcmTokens?: string[];
        activeBookingId?: string;
      }>("providers");
      await Promise.all((booking.dispatchQueueIds ?? []).map((providerId) => ensureProviderWallet(providerId)));
      const [wallets, activeBookings, minimum] = await Promise.all([
        all<{ id?: string; providerId: string; balance: number }>("wallets"),
        all<Booking>("bookings"),
        minWallet(),
      ]);
      const busyIds = new Set(activeBookings
        .filter((row) => row.id !== booking.id && ["accepted", "enroute", "arrived", "in_progress"].includes(row.status))
        .map((row) => row.providerId)
        .filter(Boolean));
      const rejected = new Set(booking.rejectedProviderIds ?? []);
      const notified = [...new Set(booking.notifiedIds ?? [])];
      const opened = Number(booking.dispatchNotifiedTotal ?? 0) > 0 || notified.length > 0 || Number(booking.dispatchRingKm ?? 0) > 0;
      const allRejected = notified.length > 0 && notified.every((providerId) => rejected.has(providerId));
      if (opened && now < deadline && !allRejected) return;

      const failOnline = async (message: string) => {
        const previousHistory = [...(booking.providerOfferHistory ?? [])];
        const nextMissed = new Set(booking.missedProviderIds ?? []);
        for (const providerId of notified) {
          if (rejected.has(providerId)) continue;
          nextMissed.add(providerId);
          if (!previousHistory.some((row) => row.providerId === providerId && row.outcome === "missed")) {
            previousHistory.push({ providerId, outcome: "missed", at: now });
          }
        }
        const failed = await claimDispatchAdvance(booking.id, expiresAt, {
          ...(booking.mode === "scheduled" ? {
            status: "cancelled" as const,
            cancelledAt: now,
            cancelledBy: "system",
            scheduledAssignmentStatus: "cancelled",
          } : {}),
          notifiedIds: [],
          missedProviderIds: [...nextMissed],
          providerOfferHistory: previousHistory,
          dispatchFailedAt: now,
          dispatchFailedMessage: message,
          events: appendEvents(booking.events, [
            newEvent("system", "dispatch_failed", message),
          ]),
        });
        if (!failed) return;
        inc("dispatch.failed");
        if (booking.mode === "scheduled") {
          try {
            await refundCancelledBookingRewards(booking);
          } catch (error) {
            console.error("[rewards] online dispatch cancellation refund failed", error);
          }
        }
        const users = await all<{ id: string; phone?: string }>("users");
        const customer = users.find((user) => user.id === booking.userId);
        await insert("notifications", {
          id: uid("ntf"),
          type: "booking_provider_unavailable",
          title: "No teacher available right now",
          message: "No eligible teacher was available for this online class. Please try again.",
          userId: booking.userId,
          userName: customer?.phone ?? booking.phone ?? "Customer",
          phone: customer?.phone ?? booking.phone ?? "",
          platform: "Booking update",
          bookingId: booking.id,
          readAt: null,
          createdAt: now,
        });
        try {
          await notifyCustomerPush(booking.userId, {
            type: "booking_provider_unavailable",
            title: "No teacher available right now",
            body: "No eligible teacher was available for this online class. Please try again.",
            bookingId: booking.id,
          });
        } catch (error) {
          console.error("[fcm] customer dispatch-failed push failed", error);
        }
        if (notified.length) {
          const tokens = providers.filter((p) => notified.includes(p.id)).flatMap((p) => p.fcmTokens ?? []);
          try { await cancelProviderJobOffer(tokens, booking.id); }
          catch (error) { console.error("[fcm] online offer cancellation failed", error); }
          const missedTokens = providers
            .filter((p) => notified.includes(p.id) && !rejected.has(p.id))
            .flatMap((p) => p.fcmTokens ?? []);
          try {
            await sendProviderJobMissed(missedTokens, {
              id: booking.id,
              serviceName: booking.serviceName,
              amount: booking.grandTotal ?? booking.amount ?? 0,
            });
          } catch (error) { console.error("[fcm] online missed booking push failed", error); }
        }
      };

      if (opened) {
        await failOnline(allRejected
          ? "All notified teachers declined or the offer expired. Please try again."
          : "No teacher accepted the online class request in time. Please try again.");
        return;
      }

      const providerById = new Map(providers.map((provider) => [provider.id, provider]));
      const queue = (booking.dispatchQueueIds ?? []).length > 0
        ? booking.dispatchQueueIds ?? []
        : providers.map((provider) => provider.id);
      const eligible = queue
        .map((id) => providerById.get(id))
        .filter((provider): provider is Provider & { fcmTokens?: string[]; activeBookingId?: string } => Boolean(provider))
        .filter((provider) => {
          const walletRows = wallets.filter((row) => row.providerId === provider.id);
          const wallet = (walletRows.find((row) => row.id === provider.id) ?? walletRows.sort((a, b) => Number(b.balance ?? 0) - Number(a.balance ?? 0))[0])?.balance ?? 0;
          return tierMatches(booking.tierPreference, providerTierOf(provider)) &&
            !rejected.has(provider.id) &&
            provider.verified === true &&
            provider.availabilityStatus === "available" &&
            !provider.activeBookingId &&
            !busyIds.has(provider.id) &&
            wallet >= minimum &&
            (provider.services ?? []).includes(booking.serviceId);
        });
      if (eligible.length === 0) {
        await failOnline("No Provider for this Service is Available Right Now, Try After Some Time");
        return;
      }
      const advanced = await claimDispatchAdvance(booking.id, expiresAt, {
        dispatchRingKm: 1,
        dispatchRadiusKm: 1,
        notifiedIds: eligible.map((provider) => provider.id),
        dispatchRingIds: eligible.map((provider) => provider.id),
        dispatchNotifiedTotal: eligible.length,
        offerExpiresAt: deadline,
        dispatchCursor: 1,
        events: appendEvents(booking.events, [
          newEvent("system", "dispatch_ring", `Online class request sent to ${eligible.length} eligible teacher(s) (first accept wins)`),
        ]),
      });
      if (!advanced) return;
      const tokens = eligible.flatMap((provider) => provider.fcmTokens ?? []);
      try {
        await sendProviderJobOffer(tokens, {
          id: booking.id,
          serviceName: booking.serviceName,
          serviceId: booking.serviceId,
          offerExpiresAt: deadline,
        });
      } catch (error) {
        console.error("[fcm] online class offer could not be sent", error);
      }
      return;
    }

    const outstanding = [...new Set(booking.notifiedIds ?? [])];
    const rejected = new Set(booking.rejectedProviderIds ?? []);
    const missed = new Set(booking.missedProviderIds ?? []);
    const ringIds = [...new Set(booking.dispatchRingIds ?? outstanding)];
    const allResponded = ringIds.length > 0 && ringIds.every((id) => rejected.has(id) || missed.has(id));
    const currentRing = Math.max(1, Number(booking.dispatchRingKm ?? 0));
    const finalRingHeldOpen = currentRing >= MAX_RADIUS_KM && now < deadline;
    // The ring that is already open stays live until its own window closes.
    // While it is live, keep looking only inside that same ring for providers
    // who finish a job and come online again (or move into the ring).
    const watchingCurrentRing = now < expiresAt && (!allResponded || finalRingHeldOpen);

    const providers = await all<Provider & {
      fcmTokens?: string[];
      activeBookingId?: string;
      locationUpdatedAt?: number;
    }>("providers");
    // Migrate legacy providers exactly once before evaluating wallet eligibility.
    // Existing wallet balances are preserved; missing wallets receive ₹500 + ledger entry.
    await Promise.all((booking.dispatchQueueIds ?? []).map((providerId) => ensureProviderWallet(providerId)));
    const wallets = await all<{ id?: string; providerId: string; balance: number }>("wallets");
    const activeBookings = await all<Booking>("bookings");
    const minimum = await minWallet();
    const busyIds = new Set(activeBookings
      .filter((row) => row.id !== booking.id && ["accepted", "enroute", "arrived", "in_progress"].includes(row.status))
      .map((row) => row.providerId)
      .filter(Boolean));
    const providerById = new Map(providers.map((provider) => [provider.id, provider]));
    const previouslyContacted = new Set([
      ...(booking.notifiedIds ?? []),
      ...(booking.dispatchRingIds ?? []),
      ...(booking.missedProviderIds ?? []),
      ...(booking.rejectedProviderIds ?? []),
      ...(booking.providerOfferHistory ?? []).map((row) => row.providerId),
    ]);
    const isEligible = (
      provider: Provider & { fcmTokens?: string[]; activeBookingId?: string; locationUpdatedAt?: number },
      ringKm: number,
      liveWindowMs: number,
    ) => {
      const distance = booking.originPoint ? haversineKm(booking.originPoint, provider) : Infinity;
      const inRing = distance <= ringKm;
      const live = provider.locationUpdatedAt != null && now - provider.locationUpdatedAt <= liveWindowMs;
      const walletRows = wallets.filter((row) => row.providerId === provider.id);
      const wallet = (walletRows.find((row) => row.id === provider.id) ?? walletRows.sort((a, b) => Number(b.balance ?? 0) - Number(a.balance ?? 0))[0])?.balance ?? 0;
      return inRing &&
        tierMatches(booking.tierPreference, providerTierOf(provider)) &&
        !previouslyContacted.has(provider.id) &&
        provider.verified === true &&
        provider.availabilityStatus === "available" &&
        !provider.activeBookingId &&
        !busyIds.has(provider.id) &&
        live &&
        wallet >= minimum &&
        (provider.services ?? []).includes(booking.serviceId);
    };

    if (watchingCurrentRing) {
      const queue = booking.dispatchQueueIds ?? [];
      const newcomers = queue
        .map((id) => providerById.get(id))
        .filter((provider): provider is Provider & { fcmTokens?: string[]; activeBookingId?: string; locationUpdatedAt?: number } => Boolean(provider))
        .filter((provider) => isEligible(provider, currentRing, RING_RESCAN_LIVE_MS));
      if (newcomers.length === 0) return;
      const newIds = newcomers.map((provider) => provider.id);
      const advanced = await claimDispatchAdvance(booking.id, expiresAt, {
        notifiedIds: [...new Set([...outstanding, ...newIds])],
        dispatchRingIds: [...new Set([...ringIds, ...newIds])],
        dispatchNotifiedTotal: Number(booking.dispatchNotifiedTotal ?? 0) + newcomers.length,
        events: appendEvents(booking.events, [
          newEvent("system", "dispatch_ring", `${newcomers.length} more provider(s) became available in the open ${currentRing} km ring`),
        ]),
      });
      if (!advanced) return;
      const tokens = newcomers.flatMap((provider) => provider.fcmTokens ?? []);
      try {
        await sendProviderJobOffer(tokens, {
          id: booking.id,
          serviceName: booking.serviceName,
          serviceId: booking.serviceId,
          offerExpiresAt: expiresAt,
        });
      } catch (error) {
        console.error("[fcm] ring re-scan provider offer could not be sent", error);
      }
      return;
    }

    const previousHistory = [...(booking.providerOfferHistory ?? [])];
    const nextMissed = new Set(missed);
    const expiredNow = now >= expiresAt && !allResponded;
    const newlyMissed: string[] = [];
    if (expiredNow) {
      for (const providerId of outstanding) {
        if (!rejected.has(providerId)) {
          nextMissed.add(providerId);
          newlyMissed.push(providerId);
          if (!previousHistory.some((row) => row.providerId === providerId && row.outcome === "missed")) {
            previousHistory.push({ providerId, outcome: "missed", at: now });
          }
        }
      }
    }

    const nextRing = Math.max(1, Number(booking.dispatchRingKm ?? 0) + 1);
    if (nextRing > MAX_RADIUS_KM || now >= deadline) {
      const failed = await claimDispatchAdvance(booking.id, expiresAt, {
        ...(booking.mode === "scheduled" ? {
          status: "cancelled" as const,
          cancelledAt: now,
          cancelledBy: "system",
          scheduledAssignmentStatus: "cancelled",
        } : {}),
        notifiedIds: [],
        missedProviderIds: [...nextMissed],
        providerOfferHistory: previousHistory,
        dispatchFailedAt: now,
        dispatchFailedMessage: booking.mode === "scheduled"
          ? "Your Scheduled booking is Cancelled due to Unavailability of Providers."
          : Number(booking.dispatchNotifiedTotal ?? 0) === 0
            ? "No Nearby Provider Found"
            : "Nearby providers were notified, but no one accepted the request. Please try again.",
        events: appendEvents(booking.events, [
          ...(outstanding.length && expiredNow
            ? [newEvent("system", "offer_missed", `${outstanding.length} provider offer(s) expired in the final search ring`)]
            : []),
          newEvent("system", "dispatch_failed", "Five-minute provider search completed across the full 5 km radius; no provider accepted"),
        ]),
      });
      if (failed) {
        inc("dispatch.failed");
        if (booking.mode === "scheduled") {
          try {
            await refundCancelledBookingRewards(booking);
          } catch (error) {
            console.error("[rewards] dispatch cancellation refund failed", error);
          }
        }
        const users = await all<{ id: string; phone?: string }>("users");
        const customer = users.find((user) => user.id === booking.userId);
        await insert("notifications", {
          id: uid("ntf"),
          type: "booking_provider_unavailable",
          title: booking.mode === "scheduled"
            ? "Scheduled booking cancelled — no provider available"
            : Number(booking.dispatchNotifiedTotal ?? 0) === 0 ? "No Nearby Provider Found" : "No provider accepted your request",
          message: booking.mode === "scheduled"
            ? "Your Scheduled booking is Cancelled due to Unavailability of Providers."
            : Number(booking.dispatchNotifiedTotal ?? 0) === 0
              ? "5 km ke andar abhi koi eligible provider nahi mila."
              : "Nearby providers ko request bheji gayi thi, lekin kisi ne accept nahi kiya. Please try again.",
          userId: booking.userId,
          userName: customer?.phone ?? booking.phone ?? "Customer",
          phone: customer?.phone ?? booking.phone ?? "",
          platform: "Booking update",
          bookingId: booking.id,
          readAt: null,
          createdAt: now,
        });
        try {
          await notifyCustomerPush(booking.userId, {
            type: "booking_provider_unavailable",
            title: booking.mode === "scheduled"
              ? "Scheduled booking cancelled — no provider available"
              : Number(booking.dispatchNotifiedTotal ?? 0) === 0 ? "No Nearby Provider Found" : "No provider accepted your request",
            body: booking.mode === "scheduled"
              ? "Your Scheduled booking is Cancelled due to Unavailability of Providers."
              : Number(booking.dispatchNotifiedTotal ?? 0) === 0
                ? "No eligible provider was found within 5 km right now."
                : "Nearby providers were notified, but no one accepted the request. Please try again.",
            bookingId: booking.id,
          });
        } catch (error) {
          console.error("[fcm] customer dispatch-failed push failed", error);
        }
        if (outstanding.length) {
          const tokens = providers.filter((p) => outstanding.includes(p.id)).flatMap((p) => p.fcmTokens ?? []);
          try { await cancelProviderJobOffer(tokens, booking.id); }
          catch (error) { console.error("[fcm] final-ring offer cancellation failed", error); }
        }
        if (newlyMissed.length) {
          const missedTokens = providers.filter((p) => newlyMissed.includes(p.id)).flatMap((p) => p.fcmTokens ?? []);
          try {
            await sendProviderJobMissed(missedTokens, {
              id: booking.id,
              serviceName: booking.serviceName,
              amount: booking.grandTotal ?? booking.amount ?? 0,
            });
          } catch (error) { console.error("[fcm] final-ring missed booking push failed", error); }
        }
      }
      return;
    }

    // Re-evaluate providers when each ring opens: they must still be online,
    // verified, not busy, wallet-funded and have a recent GPS fix.
    // FCM is an optional delivery channel, not an eligibility requirement:
    // the Web portal and Provider app also receive offers through inbox polling.
    // A Pro is notified only ONCE per booking: everyone already contacted in an
    // earlier ring (notified, missed, rejected or recorded in offer history) is
    // excluded from every later ring, including the final 5 km broadcast.
    const queue = booking.dispatchQueueIds ?? [];
    const ringProviders = queue
      .map((id) => providerById.get(id))
      .filter((provider): provider is Provider & { fcmTokens?: string[]; activeBookingId?: string; locationUpdatedAt?: number } => Boolean(provider))
      .filter((provider) => isEligible(provider, nextRing, LIVE_LOCATION_MAX_AGE_MS));

    const ringExpiry = nextRing === MAX_RADIUS_KM
      ? deadline
      : ringProviders.length ? Math.min(now + RING_WINDOW_MS, deadline) : now;
    const oldRecipients = expiredNow ? outstanding.filter((id) => !rejected.has(id)) : [];
    const ringEvent = newEvent(
      "system",
      "dispatch_ring",
      ringProviders.length
        ? nextRing === MAX_RADIUS_KM
          ? `Final 5 km broadcast; ${ringProviders.length} eligible provider(s) notified (first accept wins)`
          : `Ring ${nextRing} km opened; ${ringProviders.length} eligible provider(s) notified`
        : `Ring ${nextRing} km opened; no live eligible provider found`,
    );
    const advanced = await claimDispatchAdvance(booking.id, expiresAt, {
      dispatchRingKm: nextRing,
      dispatchRadiusKm: nextRing,
      notifiedIds: ringProviders.map((provider) => provider.id),
      dispatchRingIds: ringProviders.map((provider) => provider.id),
      dispatchNotifiedTotal: Number(booking.dispatchNotifiedTotal ?? 0) + ringProviders.length,
      offerExpiresAt: ringExpiry,
      dispatchCursor: nextRing,
      missedProviderIds: [...nextMissed],
      providerOfferHistory: previousHistory,
      events: appendEvents(booking.events, [
        ...(oldRecipients.length
          ? [newEvent("system", "offer_missed", `${oldRecipients.length} provider offer(s) expired after 60 seconds`)]
          : []),
        ringEvent,
      ]),
    });

    if (!advanced) return;

    if (oldRecipients.length) {
      const tokens = providers.filter((p) => oldRecipients.includes(p.id)).flatMap((p) => p.fcmTokens ?? []);
      try { await cancelProviderJobOffer(tokens, booking.id); }
      catch (error) { console.error("[fcm] expired-ring offer cancellation failed", error); }
      try {
        await sendProviderJobMissed(tokens, {
          id: booking.id,
          serviceName: booking.serviceName,
          amount: booking.grandTotal ?? booking.amount ?? 0,
        });
      } catch (error) { console.error("[fcm] expired-ring missed booking push failed", error); }
    }

    if (ringProviders.length) {
      const tokens = ringProviders.flatMap((provider) => provider.fcmTokens ?? []);
      try {
        await sendProviderJobOffer(tokens, {
          id: booking.id,
          serviceName: booking.serviceName,
          serviceId: booking.serviceId,
          offerExpiresAt: ringExpiry,
        });
      } catch (error) {
        console.error("[fcm] progressive provider offer could not be sent", error);
      }
      return;
    }

    // Empty rings are skipped immediately; ring five always waits for the
    // common five-minute deadline so the total search duration is preserved.
    if (ringExpiry > now) return;
  }
}
