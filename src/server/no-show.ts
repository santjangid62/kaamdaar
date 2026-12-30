/**
 * No-show handling for an accepted job.
 *
 * Provider no-show: the Pro accepted but did not reach the address within
 * PROVIDER_ARRIVAL_DEADLINE_MS. The job goes back into dispatch without that
 * Pro, the Pro pays a fixed wallet penalty, and the next eligible Pro is
 * notified. If nobody accepts in five minutes, the normal dispatch failure
 * cancels the booking.
 *
 * Customer no-show: the Pro reached the address but the customer is absent.
 * The Pro may report it after CUSTOMER_ABSENT_WAIT_MS of waiting; the cron
 * sweep cancels it automatically after CUSTOMER_ABSENT_AUTO_CANCEL_MS. The Pro
 * is not penalised, because the job was not their fault.
 */
import { all, claimBookingState, get, insert, releaseProviderBooking, uid } from "./db";
import { appendEvents, newEvent } from "./events";
import { advanceProviderDispatch } from "./dispatch";
import { matchProvidersInRings } from "../lib/match";
import { haversineKm } from "../lib/geo";
import { inc } from "./metrics";
import { applyPenalty } from "./wallet";
import { notifyCustomerPush } from "./fcm";
import { refundCancelledBookingRewards } from "./rewards";
import type { Booking, Provider } from "../lib/types";

/** An accepted Pro must reach the customer within this window. */
export const PROVIDER_ARRIVAL_DEADLINE_MS = 30 * 60_000;
/** The Pro can report an absent customer only after this much waiting. */
export const CUSTOMER_ABSENT_WAIT_MS = 10 * 60_000;
/** The sweep cancels an arrived job with no start OTP after this long. */
export const CUSTOMER_ABSENT_AUTO_CANCEL_MS = 30 * 60_000;
/** Flat wallet debit for a Pro who never arrived. */
export const NO_SHOW_PENALTY = 50;
/** A GPS ping older than this is not proof that the Pro is on the way. */
export const PROVIDER_PING_FRESH_MS = 5 * 60_000;
/** Extra travel time allowed after a fresh ping. */
export const TRAVEL_GRACE_MS = 15 * 60_000;
/** The deadline can move this far beyond the base, no more. */
export const MAX_TRAVEL_EXTENSION_MS = 60 * 60_000;
const TRAVEL_KMH = 25;
const ARRIVAL_RADIUS_KM = 0.15;

const ASSIGNED_STATUSES = ["accepted", "enroute"];
const ACTIVE_STATUSES = ["accepted", "enroute", "arrived", "in_progress"];

/**
 * When the assigned Pro is late enough to count as a no-show.
 * Scheduled jobs are accepted hours before their slot, so their clock starts
 * at the slot time, not at the accept time. A Pro who sends a fresh GPS ping
 * while still travelling gets the driving time from that ping, plus a grace,
 * so a job in motion is never penalised.
 */
export function providerNoShowAt(booking: Booking, now = Date.now()): number {
  const slot = Number(booking.scheduledAt ?? 0);
  const base = booking.mode === "scheduled" && Number.isFinite(slot) && slot > 0
    ? slot + PROVIDER_ARRIVAL_DEADLINE_MS
    : Number(booking.acceptedAt ?? booking.createdAt) + PROVIDER_ARRIVAL_DEADLINE_MS;

  const pingAt = Number(booking.pingAt ?? 0);
  if (!booking.livePoint || !booking.originPoint || !pingAt) return base;
  if (now - pingAt > PROVIDER_PING_FRESH_MS) return base;
  const distanceKm = haversineKm(booking.livePoint, booking.originPoint);
  if (distanceKm <= ARRIVAL_RADIUS_KM) return base;
  const extended = pingAt + (distanceKm / TRAVEL_KMH) * 3_600_000 + TRAVEL_GRACE_MS;
  return Math.max(base, Math.min(extended, base + MAX_TRAVEL_EXTENSION_MS));
}

/** When the Pro may report that the customer is not home. */
export function customerAbsentReportAt(booking: Booking): number {
  return Number(booking.arrivedAt ?? 0) + CUSTOMER_ABSENT_WAIT_MS;
}

async function notifyCustomer(booking: Booking, type: string, title: string, message: string, now: number) {
  await insert("notifications", {
    id: uid("ntf"),
    type,
    title,
    message,
    userId: booking.userId,
    userName: booking.phone || "Customer",
    phone: booking.phone || "",
    platform: "Booking update",
    bookingId: booking.id,
    readAt: null,
    createdAt: now,
  });
  try {
    await notifyCustomerPush(booking.userId, { type, title, body: message, bookingId: booking.id });
  } catch (error) {
    console.error("[fcm] customer no-show push failed", error);
  }
}

async function notifyProvider(providerId: string, booking: Booking, type: string, title: string, message: string, now: number) {
  await insert("notifications", {
    id: uid("ntf"),
    type,
    title,
    message,
    providerId,
    bookingId: booking.id,
    readAt: null,
    createdAt: now,
  });
}

/** Provider queue for the retry, without the Pro who did not arrive. */
async function retryQueue(booking: Booking, excludedProviderId: string): Promise<string[]> {
  const queued = [...new Set(booking.dispatchQueueIds ?? [])].filter((id) => id !== excludedProviderId);
  if (queued.length) return queued;
  const [providers, bookings] = await Promise.all([
    all<Provider>("providers"),
    all<Booking>("bookings"),
  ]);
  const busy = new Set(bookings.filter((row) => row.id !== booking.id && ACTIVE_STATUSES.includes(row.status)).map((row) => row.providerId));
  const eligible = providers.filter((provider) =>
    provider.id !== excludedProviderId &&
    provider.verified === true &&
    provider.availabilityStatus === "available" &&
    !provider.activeBookingId &&
    !busy.has(provider.id) &&
    (provider.services ?? []).includes(booking.serviceId) &&
    Number.isFinite(provider.lat) && Number.isFinite(provider.lng)
  );
  if (!booking.originPoint) return eligible.map((provider) => provider.id);
  return matchProvidersInRings(
    eligible,
    booking.serviceId,
    booking.originPoint,
    booking.tierPreference ?? "both",
  ).map((match) => match.provider.id);
}

/**
 * Handle one assigned job whose Pro did not arrive in time. Returns true when
 * this call moved the booking back into dispatch.
 */
export async function handleProviderNoShow(bookingId: string, now = Date.now()): Promise<boolean> {
  const booking = await get<Booking>("bookings", bookingId);
  if (!booking || !booking.providerId) return false;
  if (!ASSIGNED_STATUSES.includes(booking.status)) return false;
  if (now < providerNoShowAt(booking, now)) return false;

  const providerId = booking.providerId;
  const queue = await retryQueue(booking, providerId);
  const rejected = [...new Set([...(booking.rejectedProviderIds ?? []), providerId])];
  const history = [
    ...(booking.providerOfferHistory ?? []),
    { providerId, outcome: "rejected" as const, at: now },
  ];
  const claimed = await claimBookingState(bookingId, { status: ASSIGNED_STATUSES, providerId }, {
    status: "dispatched",
    providerId: "",
    providerName: "",
    providerProfile: undefined,
    providerServices: undefined,
    providerPoint: undefined,
    livePoint: undefined,
    pingAt: undefined,
    etaMinutes: undefined,
    acceptedAt: undefined,
    enrouteAt: undefined,
    arrivedAt: undefined,
    startOtp: undefined,
    startOtpExpiresAt: undefined,
    notifiedIds: [],
    dispatchRingIds: [],
    dispatchRingKm: 0,
    dispatchRadiusKm: 0,
    dispatchCursor: 0,
    dispatchQueueIds: queue,
    dispatchStartedAt: now,
    dispatchDeadlineAt: now + 5 * 60_000,
    offerExpiresAt: now,
    dispatchFailedAt: undefined,
    dispatchFailedMessage: undefined,
    missedProviderIds: [],
    rejectedProviderIds: rejected,
    providerOfferHistory: history,
    noShowProviderId: providerId,
    noShowAt: now,
    events: appendEvents(booking.events, [
      newEvent("system", "provider_no_show", `Assigned Pro did not arrive within ${PROVIDER_ARRIVAL_DEADLINE_MS / 60_000} minutes; job sent back for another Pro`, { status: "dispatched" }),
    ]),
  });
  if (!claimed) return false;

  await releaseProviderBooking(providerId, bookingId);
  await applyPenalty(providerId, NO_SHOW_PENALTY, `No-show penalty for ${booking.serviceName} · ${booking.id}`, {
    bookingId: booking.id,
    service: booking.serviceName,
    serviceCharge: booking.amount,
  });
  await notifyProvider(providerId, booking, "provider_no_show_penalty",
    "No-show penalty applied",
    `₹${NO_SHOW_PENALTY} was deducted from your wallet because you did not reach ${booking.serviceName} booking ${booking.id} in time.`, now);
  await notifyCustomer(booking, "booking_reassigning",
    "Finding another Pro",
    `Your Pro did not reach the address in time. We cancelled that assignment and are finding another Pro for ${booking.serviceName}.`, now);
  inc("bookings.no_show_provider");
  await advanceProviderDispatch(bookingId);
  return true;
}

async function cancelCustomerAbsent(booking: Booking, now: number): Promise<boolean> {
  const providerId = booking.providerId;
  const claimed = await claimBookingState(booking.id, { status: ["arrived"], providerId }, {
    status: "cancelled",
    cancelledAt: now,
    cancelledBy: "system",
    cancellationReason: "Customer was not available at the address",
    customerNoShow: true,
    customerAbsentAt: now,
    startOtp: undefined,
    startOtpExpiresAt: undefined,
    events: appendEvents(booking.events, [
      newEvent("system", "customer_no_show", "Customer was not available at the address; booking cancelled without a provider penalty", { status: "cancelled" }),
    ]),
  });
  if (!claimed) return false;

  try {
    await refundCancelledBookingRewards(booking);
  } catch (error) {
    console.error("[rewards] no-show cancellation refund failed", error);
  }
  await releaseProviderBooking(providerId, booking.id);
  await notifyCustomer(booking, "booking_customer_no_show",
    "Booking cancelled — customer not available",
    `Your ${booking.serviceName} booking was cancelled because you were not available at the address. No provider penalty was applied.`, now);
  await notifyProvider(providerId, booking, "customer_no_show",
    "Customer was not available",
    `Booking ${booking.id} was cancelled because the customer was not available. You can accept other jobs now.`, now);
  inc("bookings.no_show_customer");
  return true;
}

/**
 * The assigned Pro reports an absent customer after the waiting period.
 * Returns a reason when the report is not allowed, so the API can answer 409.
 */
export async function reportCustomerAbsent(
  bookingId: string,
  providerId: string,
  now = Date.now(),
): Promise<{ ok: boolean; error?: string }> {
  const booking = await get<Booking>("bookings", bookingId);
  if (!booking) return { ok: false, error: "Booking not found" };
  if (booking.providerId !== providerId) {
    return { ok: false, error: "Only the assigned provider can report this" };
  }
  if (booking.status !== "arrived") {
    return { ok: false, error: "Report is allowed only after you reach the address" };
  }
  if (now < customerAbsentReportAt(booking)) {
    const wait = Math.ceil((customerAbsentReportAt(booking) - now) / 60_000);
    return { ok: false, error: `Wait ${wait} more minute(s) before reporting the customer absent` };
  }
  const cancelled = await cancelCustomerAbsent(booking, now);
  if (!cancelled) return { ok: false, error: "This booking has already changed" };
  return { ok: true };
}

/** Cron sweep: auto-cancel late Pros and long-waiting arrivals. */
export async function sweepNoShows(now = Date.now()): Promise<{
  checked: number;
  providerNoShows: number;
  customerNoShows: number;
}> {
  const bookings = await all<Booking>("bookings");
  let providerNoShows = 0;
  let customerNoShows = 0;
  for (const booking of bookings) {
    if (booking.providerId && ASSIGNED_STATUSES.includes(booking.status) && now >= providerNoShowAt(booking, now)) {
      if (await handleProviderNoShow(booking.id, now)) providerNoShows += 1;
      continue;
    }
    if (booking.status === "arrived" && booking.providerId &&
        now - Number(booking.arrivedAt ?? now) >= CUSTOMER_ABSENT_AUTO_CANCEL_MS) {
      const cancelled = await cancelCustomerAbsent(booking, now);
      if (cancelled) customerNoShows += 1;
    }
  }
  return { checked: bookings.length, providerNoShows, customerNoShows };
}
