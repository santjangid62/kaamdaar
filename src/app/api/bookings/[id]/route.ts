/** PATCH /api/bookings/:id — dispatch lifecycle updates (owner-checked). */
import { NextResponse } from "next/server";
import { all, claimDispatchedBooking, claimProviderBooking, get, insert, listWhere, patch, ready, releaseProviderBooking, uid } from "../../../../server/db";
import { commissionRate, gstConfig, minWallet } from "../../../../server/settings";
import { calculateBill, commissionOnBase } from "../../../../lib/billing";
import { couponCodeOf, validateCouponCode } from "../../../../server/coupons";
import { amountForTier, priceForTier, providerTierOf } from "../../../../lib/pricing";
import { debitCommission, type WalletTxn } from "../../../../server/wallet";
import { etaMinutes, generateOtp, toProfile } from "../../../../lib/dispatch";
import { haversineKm } from "../../../../lib/geo";
import { appendEvents, eventsForChange, newEvent } from "../../../../server/events";
import { isAuthed } from "../../../../lib/admin/auth";
import { firebaseIdentityFromRequest } from "../../../../server/firebase-auth";
import { safeEqualText } from "../../../../server/security";
import { advanceProviderDispatch } from "../../../../server/dispatch";
import { scheduleNextRecurring } from "../../../../server/recurring";
import { inc } from "../../../../server/metrics";
import { cancelProviderJobOffer, notifyCustomerPush, sendProviderBookingCancelled, sendProviderPaymentVerify, type CustomerPushPayload } from "../../../../server/fcm";
import { recordCustomerCancellation } from "../../../../server/suspension";
import { refundCancelledBookingRewards, settleCompletedBookingRewards } from "../../../../server/rewards";
import type {
  Booking,
  BookingActor,
  BookingEvent,
  BookingStatus,
  Provider,
  Service,
} from "../../../../lib/types";

/** Fields the client is allowed to change on its own booking. */
const ALLOWED = new Set([
  // NB: notifiedIds is deliberately absent — the notify list is server-owned,
  // so no client can dispatch a request or mask an offer from another Pro.
  "status", "providerId",
  "paymentMethod", "date", "slot", "duration", "tipAmount",
]);

function scheduledStartAt(booking: Booking): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(booking.date ?? "")) return null;
  const match = String(booking.slot ?? "").match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const meridiem = match[3]?.toUpperCase();
  if (minute > 59 || hour > 23 || (meridiem && (hour < 1 || hour > 12))) return null;
  if (meridiem === "AM" && hour === 12) hour = 0;
  if (meridiem === "PM" && hour !== 12) hour += 12;
  const dateTime = new Date(`${booking.date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`);
  return Number.isNaN(dateTime.getTime()) ? null : dateTime.getTime();
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  let body: {
    userId?: string;
    /** One-time completion code entered by the customer. */
    completionOtp?: string;
    /** `withdrawNotify` lets a Pro drop only their own offer. */
    patch?: Partial<Booking> & {
      withdrawNotify?: string;
      /** live GPS the Provider app reports while travelling to the job */
      providerPing?: { lat: number; lng: number; accuracy?: number };
      /** Fresh device GPS captured at the moment the Pro accepts the offer. */
      providerAcceptPoint?: { lat: number; lng: number; accuracy?: number };
      /** Pro tapped "Start navigation" — timestamped server-side */
      navigationStarted?: boolean;
      startOtp?: string;
    };
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const booking = await get<Booking>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  const isOnline = booking.deliveryMode === "online";

  // Admin dashboard keeps its signed httpOnly session; customers and providers
  // must prove their Firebase phone identity on every mutation.
  const admin = await isAuthed();
  let actorRole: "admin" | "customer" | "provider" = admin ? "admin" : "customer";
  let authenticatedProviderId = "";
  if (!admin) {
    const identity = await firebaseIdentityFromRequest(req);
    if (!identity) {
      return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
    }
    if (!identity.role || !identity.accountId) {
      return NextResponse.json({ error: "A valid signed-in session is required" }, { status: 401 });
    }
    const providerId = identity.accountId;
    if (identity.role === "provider" &&
        (booking.providerId === providerId ||
          (booking.status === "dispatched" && (booking.notifiedIds ?? []).includes(providerId)))) {
      actorRole = "provider";
      authenticatedProviderId = providerId;
    } else if (identity.role === "customer" && booking.userId === providerId) {
      actorRole = "customer";
    } else {
      return NextResponse.json({ error: "Not authorized for this booking" }, { status: 403 });
    }
  }

  const changes: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body.patch ?? {})) {
    if (ALLOWED.has(k)) changes[k] = v;
  }
  // Providers may not change scheduling or payment fields directly; those are
  // set by the server lifecycle and by the explicit payment-report flow below.
  if (actorRole === "provider") {
    for (const key of ["date", "slot", "duration", "paymentMethod"]) delete changes[key];
  }
  // Customers may cancel their own active booking; provider lifecycle changes are server-verified.
  if (actorRole === "customer") {
    const keys = Object.keys(body.patch ?? {});
    const customerFields = new Set(["status", "cancellationReason", "paymentMethod", "paymentReference", "paymentSubmitted", "date", "slot", "tipAmount"]);
    if (keys.some((key) => !customerFields.has(key))) {
      return NextResponse.json({ error: "Customers cannot edit provider or dispatch fields" }, { status: 403 });
    }
    // Tip for the professional: editable only before payment is verified.
    if (keys.includes("tipAmount")) {
      if (booking.status !== "completed") {
        return NextResponse.json({ error: "A tip can be added only after the service is completed" }, { status: 409 });
      }
      if (booking.paidAt || booking.paymentStatus === "verified") {
        return NextResponse.json({ error: "Tip cannot be changed after payment is verified" }, { status: 409 });
      }
      const requestedTip = Math.round(Number(body.patch?.tipAmount));
      if (!Number.isFinite(requestedTip) || requestedTip < 0 || requestedTip > 2000) {
        return NextResponse.json({ error: "Tip must be between ₹0 and ₹2,000" }, { status: 422 });
      }
      const previousTip = Math.max(0, Number(booking.tipAmount ?? 0));
      const baseTotal = Math.max(0, Number(booking.grandTotal ?? booking.amount ?? 0) - previousTip);
      changes.tipAmount = requestedTip;
      changes.grandTotal = baseTotal + requestedTip;
      changes.amount = baseTotal + requestedTip;
    }
    const now = Date.now();
    const scheduledAt = booking.mode === "scheduled" ? scheduledStartAt(booking) : null;
    const scheduledCutoff = scheduledAt == null ? null : scheduledAt - 2 * 60 * 60_000;
    const isScheduledChange = booking.mode === "scheduled" && (changes.date !== undefined || changes.slot !== undefined);
    // A scheduled booking whose slot has already passed can still be cancelled
    // by the customer (it is effectively expired), even though the 2-hour
    // pre-slot change window has closed.
    const isExpiredScheduledCancellation =
      booking.mode === "scheduled" && changes.status === "cancelled" &&
      scheduledAt != null && now >= scheduledAt;
    if (isScheduledChange || (booking.mode === "scheduled" && changes.status === "cancelled" && !isExpiredScheduledCancellation)) {
      if (scheduledCutoff == null || now > scheduledCutoff) {
        return NextResponse.json({ error: "Scheduled booking can only be rescheduled or cancelled at least 2 hours before its slot. Please contact Admin." }, { status: 409 });
      }
      if (!["scheduled", "accepted", "dispatched"].includes(booking.status)) {
        return NextResponse.json({ error: "This scheduled booking can no longer be changed." }, { status: 409 });
      }
      if (isScheduledChange) {
        const nextDate = String(changes.date ?? booking.date);
        const nextSlot = String(changes.slot ?? booking.slot);
        const candidate = scheduledStartAt({ ...booking, date: nextDate, slot: nextSlot });
        if (!candidate || candidate <= now + 2 * 60 * 60_000) {
          return NextResponse.json({ error: "Choose a valid slot at least 2 hours in the future." }, { status: 422 });
        }
        changes.date = nextDate;
        changes.slot = nextSlot;
        changes.scheduledAt = candidate;
        changes.scheduledAssignmentAt = candidate - 5 * 60 * 60_000;
        changes.scheduledAssignmentStatus = "waiting";
        changes.status = "scheduled";
        changes.providerId = "";
        changes.providerName = "";
        changes.providerProfile = undefined;
        changes.providerPoint = undefined;
        changes.livePoint = undefined;
        changes.pingAt = undefined;
        changes.acceptedAt = undefined;
        changes.enrouteAt = undefined;
        changes.arrivedAt = undefined;
        changes.notifiedIds = [];
        changes.dispatchQueueIds = [];
        changes.dispatchRingIds = [];
        changes.dispatchCursor = 0;
        changes.dispatchRingKm = 0;
        changes.dispatchRadiusKm = 0;
        changes.dispatchStartedAt = undefined;
        changes.dispatchDeadlineAt = undefined;
        changes.offerExpiresAt = undefined;
        changes.dispatchNotifiedTotal = 0;
        changes.dispatchFailedAt = undefined;
        changes.dispatchFailedMessage = undefined;
        changes.missedProviderIds = [];
        changes.rejectedProviderIds = [];
        changes.providerOfferHistory = [];
        changes.rescheduledAt = now;
        changes.rescheduleCount = Number((booking as Booking & { rescheduleCount?: number }).rescheduleCount ?? 0) + 1;
      }
    }
    if (body.patch?.status === "cancelled") {
      if (["completed", "cancelled", "in_progress", "pending_confirm"].includes(booking.status)) {
        return NextResponse.json({ error: "This booking can no longer be cancelled at this stage. Contact support." }, { status: 409 });
      }
      changes.cancelledAt = now;
      changes.cancelledBy = "customer";
      changes.cancellationReason = String((body.patch as Record<string, unknown>)?.cancellationReason ?? "Cancelled by customer").slice(0, 300);
      changes.notifiedIds = [];
    } else if (body.patch?.status !== undefined) {
      return NextResponse.json({ error: "Customers can only cancel an active booking" }, { status: 403 });
    }
    if (body.patch?.paymentMethod !== undefined) {
      const method = String(body.patch.paymentMethod);
      if (booking.status !== "completed" || booking.paidAt || booking.paymentReportedAt ||
          !new Set(["cash", "upi"]).has(method)) {
        return NextResponse.json({ error: "Payment method can be selected only for an unpaid completed booking" }, { status: 409 });
      }
      changes.paymentMethod = method;
      changes.paymentSelectedAt = Date.now();
      changes.paymentStatus = "selected";
      if (method === "upi") {
        // Show the assigned Pro's UPI QR immediately when UPI is chosen.
        const provider = booking.providerId ? await get<Provider>("providers", booking.providerId) : null;
        const current = booking.providerProfile;
        if (provider && current) {
          changes.providerProfile = {
            ...current,
            upiQrCode: current.upiQrCode ?? provider.upiQrCode,
            upiId: current.upiId ?? provider.upiId,
          };
        } else if (provider && !current) {
          changes.providerProfile = toProfile(provider, 0);
        }
      }
    }
    if (body.patch?.paymentSubmitted === true) {
      // Customer tapped the Payment button on the Payment Invoice. Both Cash
      // and UPI are allowed; the Provider is notified to confirm receipt.
      if (booking.status !== "completed" || booking.paidAt || booking.paymentReportedAt ||
          booking.paymentStatus === "verified" || !booking.providerId) {
        return NextResponse.json({ error: "Payment can be submitted only once for an unpaid completed booking" }, { status: 409 });
      }
      const productMethod = String(body.patch?.paymentMethod ?? booking.paymentMethod ?? "");
      if (!new Set(["cash", "upi"]).has(productMethod)) {
        return NextResponse.json({ error: "Choose Cash or UPI before making the payment" }, { status: 422 });
      }
      const reference = String(body.patch?.paymentReference ?? "").trim().slice(0, 100);
      changes.paymentMethod = productMethod;
      if (reference) changes.paymentReference = reference;
      changes.paymentStatus = "reported";
      changes.paymentSelectedAt = booking.paymentSelectedAt ?? Date.now();
      changes.paymentReportedAt = Date.now();
      changes.paymentReportedBy = booking.userId;
    } else if (body.patch?.paymentReference !== undefined) {
      if (booking.status !== "completed" || booking.paidAt || booking.paymentReportedAt ||
          booking.paymentStatus === "verified" || !booking.providerId) {
        return NextResponse.json({ error: "UPI payment can be reported only once for an unpaid completed booking" }, { status: 409 });
      }
      const method = String(changes.paymentMethod ?? booking.paymentMethod ?? "upi");
      if (method !== "upi") {
        return NextResponse.json({ error: "Only UPI payments can be reported by the customer" }, { status: 409 });
      }
      const reference = String(body.patch?.paymentReference ?? "").trim().slice(0, 100);
      if (reference.length < 6) {
        return NextResponse.json({ error: "UPI transaction/reference ID is required" }, { status: 422 });
      }
      changes.paymentMethod = "upi";
      changes.paymentReference = reference;
      changes.paymentStatus = "reported";
      changes.paymentReportedAt = Date.now();
      changes.paymentReportedBy = booking.userId;
    }
  }

  if (actorRole === "provider") {
    if (body.patch?.providerId && body.patch.providerId !== authenticatedProviderId) {
      return NextResponse.json({ error: "Provider identity mismatch" }, { status: 403 });
    }
    if (changes.status === "accepted") {
      const offerExpiresAt = booking.offerExpiresAt ??
        ((booking.dispatchedAt ?? booking.createdAt) + 60_000);
      if (booking.status !== "dispatched" ||
          !(booking.notifiedIds ?? []).includes(authenticatedProviderId) ||
          Date.now() >= offerExpiresAt) {
        return NextResponse.json({ error: "This provider offer is no longer active or has expired" }, { status: 409 });
      }
      changes.providerId = authenticatedProviderId;
      if (booking.mode === "scheduled") changes.scheduledAssignmentStatus = "assigned";
    } else if (booking.providerId !== authenticatedProviderId && !body.patch?.withdrawNotify) {
      return NextResponse.json({ error: "Only the assigned provider can update this job" }, { status: 403 });
    }
    const providerStatuses = new Set(["accepted", "enroute", "arrived", "in_progress", "pending_confirm", "completed", "cancelled"]);
    if (typeof changes.status === "string" && !providerStatuses.has(changes.status)) {
      return NextResponse.json({ error: "Invalid provider booking status" }, { status: 403 });
    }
    if (isOnline && (changes.status === "enroute" || changes.status === "arrived")) {
      return NextResponse.json({ error: "Online classes do not use travel or arrival steps" }, { status: 409 });
    }
    if (changes.status === "cancelled") {
      const reason = String((body.patch as Record<string, unknown>)?.cancellationReason ?? "").trim().slice(0, 500);
      if (reason.length < 10) {
        return NextResponse.json({ error: "Please provide a genuine cancellation reason (at least 10 characters)." }, { status: 422 });
      }
      if (!["accepted", "scheduled", "enroute", "arrived", "in_progress"].includes(booking.status)) {
        return NextResponse.json({ error: "Provider cancellation request is not allowed at this booking stage." }, { status: 409 });
      }
      if (booking.mode === "scheduled" && booking.providerId === authenticatedProviderId) {
        // A scheduled Pro who withdraws after accepting is skipped; the same
        // scheduled booking immediately continues to the next eligible Pro.
        const now = Date.now();
        changes.status = "dispatched";
        changes.providerId = "";
        changes.providerName = "";
        changes.providerProfile = undefined;
        changes.providerPoint = undefined;
        changes.livePoint = undefined;
        changes.pingAt = undefined;
        changes.acceptedAt = undefined;
        changes.enrouteAt = undefined;
        changes.arrivedAt = undefined;
        changes.startOtp = undefined;
        changes.startOtpExpiresAt = undefined;
        changes.notifiedIds = [];
        changes.dispatchRingIds = [];
        changes.dispatchRingKm = 0;
        changes.dispatchRadiusKm = 0;
        changes.dispatchCursor = 0;
        changes.dispatchStartedAt = now;
        changes.dispatchDeadlineAt = now + 5 * 60_000;
        changes.offerExpiresAt = now;
        changes.dispatchFailedAt = undefined;
        changes.dispatchFailedMessage = undefined;
        changes.scheduledAssignmentStatus = "searching";
        changes.rejectedProviderIds = [...new Set([...(booking.rejectedProviderIds ?? []), authenticatedProviderId])];
        changes.providerOfferHistory = [
          ...(booking.providerOfferHistory ?? []),
          { providerId: authenticatedProviderId, outcome: "rejected" as const, at: now },
        ];
        delete changes.cancelledAt;
        delete changes.cancelledBy;
        delete changes.cancellationReason;
      } else {
        // For instant bookings, preserve the existing Admin review process.
        changes.cancellationRequest = {
          requestedAt: Date.now(),
          requestedBy: authenticatedProviderId,
          providerName: booking.providerName,
          reason,
          status: "pending",
        };
        delete changes.status;
        delete changes.cancelledAt;
        delete changes.cancelledBy;
        delete changes.cancellationReason;
      }
    }
    if (changes.status === "enroute") {
      if (!["accepted", "scheduled"].includes(booking.status)) {
        return NextResponse.json({ error: "Navigation can start only for an accepted or scheduled job" }, { status: 409 });
      }
      if (booking.mode === "scheduled") {
        const scheduledAt = scheduledStartAt(booking);
        if (!scheduledAt || Date.now() < scheduledAt - 30 * 60_000) {
          return NextResponse.json({ error: "This scheduled job can be started 30 minutes before its selected time" }, { status: 409 });
        }
      }
      changes.enrouteAt = Date.now();
    }
    if (changes.status === "arrived") {
      const point = booking.livePoint ?? booking.providerPoint;
      if (booking.status !== "enroute" || !point || !booking.pingAt ||
          Date.now() - booking.pingAt > 30_000 || !booking.originPoint ||
          haversineKm(point, booking.originPoint) > 0.15) {
        return NextResponse.json({ error: "Arrival can be confirmed only within 150 metres with a fresh GPS fix" }, { status: 409 });
      }
      changes.arrivedAt = Date.now();
      changes.startOtp = generateOtp();
      changes.startOtpExpiresAt = Date.now() + 5 * 60_000;
    }
    if (changes.status === "in_progress") {
      if (isOnline) {
        if (booking.status !== "accepted") {
          return NextResponse.json({ error: "Online class can start only after it is accepted" }, { status: 409 });
        }
        changes.startedAt = Date.now();
        changes.workSegments = [{ startedAt: Date.now() }];
      } else {
        if (booking.status !== "arrived" || !booking.startOtp ||
            !booking.startOtpExpiresAt || Date.now() >= booking.startOtpExpiresAt) {
          return NextResponse.json({ error: "Start OTP expired. Ask the customer for the newly generated OTP." }, { status: 409 });
        }
        if (!safeEqualText(String(body.patch?.startOtp ?? ""), booking.startOtp)) {
          return NextResponse.json({ error: "A valid customer start OTP is required" }, { status: 403 });
        }
        changes.startedAt = Date.now();
        changes.workSegments = [{ startedAt: Date.now() }];
      }
    }
    if (changes.status === "pending_confirm") {
      if (booking.status !== "in_progress") {
        return NextResponse.json({ error: "Work can be completed only after it has started" }, { status: 409 });
      }
      if (booking.additionalWorkProposal?.status === "pending" &&
          (booking.additionalWorkProposal.expiresAt ?? 0) > Date.now()) {
        return NextResponse.json({ error: "Wait for the customer to accept or reject the additional-work quote before completing the job" }, { status: 409 });
      }
      changes.workMarkedCompleteAt = Date.now();
      changes.completeOtp = generateOtp();
      changes.completeOtpExpiresAt = Date.now() + 5 * 60_000;
      const segments = [...(booking.workSegments ?? [])];
      const last = segments[segments.length - 1];
      if (last && !last.endedAt) segments[segments.length - 1] = { ...last, endedAt: Date.now() };
      changes.workSegments = segments;
    }
    if (changes.status === "completed") {
      if (booking.status !== "pending_confirm" || !booking.completeOtp ||
          !booking.completeOtpExpiresAt || Date.now() >= booking.completeOtpExpiresAt) {
        return NextResponse.json({ error: "Completion OTP expired. Ask the customer for the newly generated OTP." }, { status: 409 });
      }
      if (!safeEqualText(String(body.completionOtp ?? ""), booking.completeOtp)) {
        return NextResponse.json({ error: "Customer completion OTP is invalid" }, { status: 403 });
      }
      changes.completedAt = Date.now();
    }
    if (body.patch?.paymentReported === true || body.patch?.paymentConfirmed === true) {
      // Provider confirmed "Payment Received". This closes the payment
      // automatically — no manual Admin approval is needed.
      if (booking.status !== "completed" || booking.paidAt || booking.paymentStatus === "verified") {
        return NextResponse.json({ error: "Payment can be confirmed once, after customer completion verification" }, { status: 409 });
      }
      const method = String(body.patch?.paymentMethod ?? booking.paymentMethod ?? "");
      if (!new Set(["cash", "upi"]).has(method)) return NextResponse.json({ error: "Select cash or UPI payment" }, { status: 422 });
      if (booking.paymentMethod && booking.paymentMethod !== method) {
        return NextResponse.json({ error: "Provider payment method must match the customer's selection" }, { status: 409 });
      }
      const reference = String(body.patch?.paymentReference ?? booking.paymentReference ?? "").trim().slice(0, 100);
      const now = Date.now();
      changes.paymentStatus = "verified";
      changes.paymentMethod = method;
      changes.paymentReference = reference;
      changes.paymentReportedAt = booking.paymentReportedAt ?? now;
      changes.paymentReportedBy = booking.paymentReportedBy ?? authenticatedProviderId;
      changes.paymentVerifiedAt = now;
      changes.paymentVerifiedBy = authenticatedProviderId;
      changes.paidAt = now;
    }
    if (body.patch?.paidAt !== undefined) {
      return NextResponse.json({ error: "Payment is verified automatically when the provider confirms receipt" }, { status: 403 });
    }
  }

  // commission stays server-owned; recalculate if the amount ever changes
  if (typeof changes.amount === "number" && changes.tipAmount === undefined) delete changes.amount;

  // A Pro may withdraw only their own offer; the id comes from Firebase identity.
  let withdraw = body.patch?.withdrawNotify;
  if (actorRole === "provider" && withdraw) {
    if (withdraw !== authenticatedProviderId) {
      return NextResponse.json({ error: "Provider identity mismatch" }, { status: 403 });
    }
    withdraw = authenticatedProviderId;
  }
  if (typeof withdraw === "string" && withdraw) {
    const offerExpiresAt = booking.offerExpiresAt ??
      ((booking.dispatchedAt ?? booking.createdAt) + 60_000);
    if (booking.status !== "dispatched" ||
        !(booking.notifiedIds ?? []).includes(withdraw) ||
        Date.now() >= offerExpiresAt) {
      return NextResponse.json({ error: "This provider offer is no longer active or has expired" }, { status: 409 });
    }
  }
  if (typeof withdraw === "string" && withdraw) {
    changes.notifiedIds = (booking.notifiedIds ?? []).filter((pid) => pid !== withdraw);
    changes.rejectedProviderIds = [...new Set([...(booking.rejectedProviderIds ?? []), withdraw])];
    const history = [...(booking.providerOfferHistory ?? [])];
    if (!history.some((row) => row.providerId === withdraw && row.outcome === "rejected")) {
      history.push({ providerId: withdraw, outcome: "rejected", at: Date.now() });
    }
    changes.providerOfferHistory = history;
    // The dispatcher advances immediately only when every recipient in this ring has responded.
  }

  /* ---- live tracking: the Pro app reports its GPS while travelling ----
   * Only the Pro holding this job may move its pin, and the server stamps the
   * receipt time, so the customer map and the Admin panel can tell a fresh
   * position from a stale one. */
  const ping = body.patch?.providerPing;
  let pinged = false;
  if (ping && (!Number.isFinite(ping.lat) || !Number.isFinite(ping.lng))) {
    return NextResponse.json({ error: "providerPing needs numeric lat/lng" }, { status: 422 });
  }
  if (ping && (Math.abs(ping.lat) > 90 || Math.abs(ping.lng) > 180)) {
    return NextResponse.json({ error: "providerPing is outside valid coordinates" }, { status: 422 });
  }
  if (ping) {
    // Fraud signal: implausibly fast location jump between pings.
    if (booking.livePoint && booking.pingAt) {
      const dtHours = (Date.now() - booking.pingAt) / 3_600_000;
      if (dtHours > 0) {
        const km = haversineKm(booking.livePoint, { lat: ping.lat, lng: ping.lng });
        const speedKmh = km / dtHours;
        if (speedKmh > 200) {
          inc("fraud.location_jump");
          console.warn("[fraud] implausible provider location jump", booking.id, speedKmh.toFixed(0));
        }
      }
    }
    if (actorRole !== "provider" || booking.status !== "enroute") {
      return NextResponse.json({ error: "Live GPS is accepted only from the assigned provider while en route" }, { status: 403 });
    }
    if (!booking.providerId) {
      return NextResponse.json(
        { error: "No Pro is assigned to this job yet" },
        { status: 409 },
      );
    }
    changes.livePoint = { lat: ping.lat, lng: ping.lng };
    changes.pingAt = Date.now();
    changes.pingCount = (booking.pingCount ?? 0) + 1;
    // Auto-arrival: if the Pro is en route and pings within 150 m of the
    // origin with a fresh fix, transition to arrived and issue the start OTP
    // without waiting for a manual tap.
    if (booking.status === "enroute" && booking.originPoint) {
      const distance = haversineKm({ lat: ping.lat, lng: ping.lng }, booking.originPoint);
      if (distance <= 0.15) {
        changes.status = "arrived";
        changes.arrivedAt = Date.now();
        changes.startOtp = generateOtp();
        changes.startOtpExpiresAt = Date.now() + 5 * 60_000;
      }
    }
    // the first ping is also where the journey started
    if (!booking.providerPoint) {
      changes.providerPoint = { lat: ping.lat, lng: ping.lng };
    }
    pinged = true;
  }

  if (body.patch?.navigationStarted === true && booking.providerId) {
    if (actorRole !== "provider" || booking.status !== "accepted") {
      return NextResponse.json({ error: "Navigation can start only for an accepted job" }, { status: 409 });
    }
    if (!booking.navigationStartedAt) changes.navigationStartedAt = Date.now();
  }

  // First accept wins (Rapido-style dispatch): once a request is allotted to
  // a Pro, no other Pro's accept can take it over — the race between two
  // providers tapping Accept is decided here, not by client timing. The
  // notify list is withdrawn server-side as well, so every other Pro's phone
  // stops showing the offer in the same write.
  if (changes.status === "accepted") {
    const expiresAt = booking.offerExpiresAt ?? ((booking.dispatchedAt ?? booking.createdAt) + 60_000);
    if (booking.status !== "dispatched" || Date.now() >= expiresAt) {
      return NextResponse.json({ error: "This provider offer has expired" }, { status: 409 });
    }
    const acceptingId =
      typeof changes.providerId === "string" ? changes.providerId : "";
    if (!acceptingId) {
      return NextResponse.json(
        { error: "providerId is required to accept" },
        { status: 422 },
      );
    }
    if (booking.providerId && booking.providerId !== acceptingId) {
      return NextResponse.json(
        { error: "Request already accepted by another Pro" },
        { status: 409 },
      );
    }
    const notified = booking.notifiedIds ?? [];
    if (booking.providerId !== acceptingId && !notified.includes(acceptingId)) {
      return NextResponse.json(
        { error: "This request is no longer offered to you" },
        { status: 403 },
      );
    }
    // The dispatch list is authoritative: an arbitrary provider id must not
    // be able to claim a booking when notifiedIds is empty or malformed.
    const pro = await get<Provider>("providers", acceptingId);
    if (!pro) {
      return NextResponse.json({ error: "Professional account not found" }, { status: 404 });
    }
    if (!pro.verified || pro.availabilityStatus !== "available") {
      return NextResponse.json({ error: "Only verified, online professionals can accept new jobs" }, { status: 403 });
    }
    if (!(pro.services ?? []).includes(booking.serviceId)) {
      return NextResponse.json({ error: "You are not eligible for this service" }, { status: 403 });
    }
    if (!isOnline && (!Number.isFinite(pro.lat) || !Number.isFinite(pro.lng) ||
        Math.abs(pro.lat) > 90 || Math.abs(pro.lng) > 180)) {
      return NextResponse.json({ error: "Professional location is not configured" }, { status: 409 });
    }
    // Use a fresh device fix when the Pro accepts; online classes do not need GPS.
    const acceptPoint = body.patch?.providerAcceptPoint;
    if (acceptPoint && (
      !Number.isFinite(acceptPoint.lat) || !Number.isFinite(acceptPoint.lng) ||
      Math.abs(acceptPoint.lat) > 90 || Math.abs(acceptPoint.lng) > 180
    )) {
      return NextResponse.json({ error: "Invalid GPS location from professional device" }, { status: 422 });
    }
    if (!isOnline && !acceptPoint) {
      return NextResponse.json({ error: "Current GPS location is required to accept this job" }, { status: 422 });
    }
    // Freeze the Pro's public details, ETA and start OTP server-side so the
    // customer's card never depends on a client-supplied profile.
    const [wallets, minimum] = await Promise.all([
      all<{ providerId: string; balance: number }>("wallets"),
      minWallet(),
    ]);
    const balance = wallets.find((wallet) => wallet.providerId === acceptingId)?.balance ?? 0;
    if (balance < minimum) {
      return NextResponse.json(
        { error: `Wallet balance must be at least ₹${minimum} to accept jobs` },
        { status: 409 },
      );
    }
    if (pro) {
      const distanceKm = !isOnline && acceptPoint && booking.originPoint
        ? haversineKm(booking.originPoint, acceptPoint)
        : 0;
      const tier = providerTierOf(pro);
      changes.providerName = pro.name;
      changes.providerTier = tier;
      changes.providerProfile = toProfile(pro, distanceKm);
      changes.providerServices = [...new Set(pro.services ?? [])];
      // A "both" request started at the base rate. If a Premium Pro takes it,
      // re-price the frozen cart to the Premium rate so the customer pays the
      // branded rate they were shown.
      if ((booking.tierPreference ?? "both") === "both") {
        const catalogue = await all<Service & { parent?: string }>("services");
        const rows = [booking.serviceId, ...(booking.selectedSubServiceIds ?? [])]
          .map((serviceId) => catalogue.find((row) => row.id === serviceId))
          .filter((row): row is Service => Boolean(row));
        const priced = Math.round(amountForTier(rows, tier));
        const priorSubtotal = Math.round(Number(booking.subtotal ?? booking.amount ?? 0));
        if (priced > 0 && priced !== priorSubtotal) {
          const rate = await commissionRate();
          let discount = 0;
          let coupon = null;
          if (booking.couponCode) {
            const result = await validateCouponCode(booking.couponCode, {
              amount: priced,
              serviceIds: rows.map((row) => row.id),
              categoryIds: rows.map((row) => String((row as Service & { categoryId?: string }).categoryId ?? "")).filter(Boolean),
              categoryNames: rows.map((row) => String(row.category ?? "")).filter(Boolean),
            });
            if (result.ok) {
              discount = result.discount;
              coupon = result.coupon;
            }
          }
          const bill = calculateBill(priced, discount, await gstConfig());
          changes.subtotal = bill.subtotal;
          changes.discount = bill.discount;
          changes.couponCode = coupon ? couponCodeOf(coupon) : booking.couponCode;
          changes.couponName = coupon?.name ?? booking.couponName;
          changes.taxableAmount = bill.taxableAmount;
          changes.cgst = bill.cgst;
          changes.sgst = bill.sgst;
          changes.totalGst = bill.totalGst;
          changes.grandTotal = bill.grandTotal;
          changes.amount = bill.grandTotal;
          changes.commission = commissionOnBase(bill.taxableAmount, rate);
          changes.serviceItems = (booking.serviceItems ?? []).map((item) => {
            const row = catalogue.find((candidate) => candidate.id === item.id);
            return row ? { ...item, price: priceForTier(row, tier) } : item;
          });
        }
      }
      if (isOnline) {
        changes.providerPoint = undefined;
        changes.livePoint = undefined;
        changes.pingAt = undefined;
        changes.etaMinutes = 0;
      } else if (acceptPoint) {
        changes.providerPoint = { lat: acceptPoint.lat, lng: acceptPoint.lng, accuracy: acceptPoint.accuracy };
        changes.livePoint = { lat: acceptPoint.lat, lng: acceptPoint.lng, accuracy: acceptPoint.accuracy };
        changes.pingAt = Date.now();
        changes.etaMinutes = etaMinutes(distanceKm);
      }
    }
    changes.notifiedIds = []; // withdrawn from every other Pro
    changes.acceptedAt =
      typeof changes.acceptedAt === "number" ? changes.acceptedAt : Date.now();

    // Re-check legacy/current jobs before acquiring the atomic provider lock.
    const activeJobs = await all<Booking>("bookings");
    const alreadyWorking = activeJobs.some((job) =>
      job.id !== id && job.providerId === acceptingId &&
      ["accepted", "enroute", "arrived", "in_progress"].includes(job.status)
    );
    if (alreadyWorking) {
      return NextResponse.json(
        { error: "You already have an active job. Mark it completed before accepting another request." },
        { status: 409 },
      );
    }
    // Reserve the professional as well as the booking. This prevents two
    // different customers from concurrently assigning separate jobs to one Pro.
    const providerLocked = await claimProviderBooking(acceptingId, id);
    if (!providerLocked) {
      return NextResponse.json(
        { error: "You are already busy with another job. Mark that work completed before accepting a new request." },
        { status: 409 },
      );
    }
    // Compare-and-set prevents two Pros accepting the same dispatch.
    const claimed = await claimDispatchedBooking(id, acceptingId, Date.now());
    if (!claimed) {
      await releaseProviderBooking(acceptingId, id);
      return NextResponse.json(
        { error: "Request already accepted or this provider offer has expired" },
        { status: 409 },
      );
    }
    inc("bookings.accepted");
    // The booking claim cleared notifiedIds atomically. Send a cancellation
    // push to every other Pro who received this broadcast so their local alert
    // disappears immediately, even when their app is backgrounded.
    const otherRecipientIds = (booking.notifiedIds ?? []).filter((providerId) => providerId !== acceptingId);
    if (otherRecipientIds.length) {
      const providerRows = await all<Provider & { fcmTokens?: string[] }>("providers");
      const cancelTokens = providerRows
        .filter((provider) => otherRecipientIds.includes(provider.id))
        .flatMap((provider) => provider.fcmTokens ?? []);
      try {
        await cancelProviderJobOffer(cancelTokens, id);
      } catch (error) {
        console.error("[fcm] accepted-offer cancellation push failed", error);
      }
    }
  }

  /* ---- audit trail: written here, never by a client ---- */
  const actor: BookingActor = actorRole;
  const added: BookingEvent[] = [];
  if (typeof changes.status === "string" && changes.status !== booking.status) {
    added.push(
      ...eventsForChange({
        status: changes.status as BookingStatus,
        actor,
        point: booking.originPoint,
        detail:
          changes.status === "accepted" && changes.providerName
            ? (isOnline
                ? `${String(changes.providerName)} accepted · Online class`
                : `${String(changes.providerName)} accepted · ETA ${Number(changes.etaMinutes ?? 0)} min`)
            : changes.status === "cancelled" ? String(changes.cancellationReason ?? "Booking cancelled") : undefined,
      }),
    );
  }
  if (typeof withdraw === "string" && withdraw) {
    added.push(newEvent("provider", "declined", `Offer declined by Pro ${withdraw}`));
  }
  if (actorRole === "provider" && booking.mode === "scheduled" && changes.status === "dispatched") {
    added.push(newEvent("provider", "scheduled_provider_withdrew", `Assigned provider withdrew from scheduled booking: ${String((body.patch as Record<string, unknown>)?.cancellationReason ?? "Provider unavailable")}`, { status: "dispatched" }));
  }
  if (changes.navigationStartedAt) {
    added.push(newEvent("provider", "navigation", "Pro started navigation to the customer"));
  }
  const customerSubmittedPayment = actorRole === "customer" &&
    (body.patch?.paymentSubmitted === true || body.patch?.paymentReference !== undefined);
  const providerConfirmedPayment = actorRole === "provider" &&
    (body.patch?.paymentReported === true || body.patch?.paymentConfirmed === true);
  if (customerSubmittedPayment) {
    added.push(newEvent("customer", "payment_submitted", `Customer submitted ${String(changes.paymentMethod ?? booking.paymentMethod).toUpperCase()} payment; provider verification pending`));
  }
  if (providerConfirmedPayment) {
    added.push(newEvent("provider", "payment_reported", `Provider confirmed ${String(changes.paymentMethod).toUpperCase()} payment received`));
    added.push(newEvent("provider", "paid", "Payment auto-verified after provider confirmation"));
  }
  if (pinged && !booking.livePoint) {
    added.push(newEvent("provider", "ping", "Live GPS tracking started"));
  }
  if (added.length) changes.events = appendEvents(booking.events, added);

  const updated = await patch<Booking>("bookings", id, changes);
  if (!updated) {
    if (actorRole === "provider" && changes.status === "accepted" && authenticatedProviderId) {
      await releaseProviderBooking(authenticatedProviderId, id);
    }
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }
  if ((typeof withdraw === "string" && withdraw && updated.status === "dispatched") ||
      (actorRole === "provider" && booking.mode === "scheduled" && changes.status === "dispatched")) {
    await advanceProviderDispatch(id);
  }
  // The Pro becomes available immediately after tapping Work Completed
  // (pending_confirm), not after the customer enters the completion OTP.
  if (booking.providerId && (
    ["completed", "cancelled", "dispatched", "pending_confirm"].includes(String(changes.status ?? "")) ||
    (actorRole === "customer" && (changes.date !== undefined || changes.slot !== undefined))
  )) {
    await releaseProviderBooking(booking.providerId, id);
  }
  // Keep the provider's completed-jobs counter in sync with verified completions.
  if (changes.status === "completed" && booking.providerId) {
    try {
      const prov = await get<Record<string, unknown>>("providers", booking.providerId);
      if (prov) {
        await patch("providers", booking.providerId, { jobs: Number(prov.jobs ?? 0) + 1 });
      }
    } catch {
      // Non-fatal: profile count stays stale rather than failing the completion.
    }
  }
  // Reward points: earn once on completion. The referral window advances only
  // for a real completed booking (not a recurring follow-up).
  if (updated.status === "completed" && booking.status !== "completed") {
    try {
      await settleCompletedBookingRewards(updated);
    } catch (error) {
      console.error("[rewards] completion settlement failed", error);
    }
  }
  // Cancelled bookings return redeemed points once and never use the referral window.
  if (updated.status === "cancelled" && booking.status !== "cancelled") {
    try {
      await refundCancelledBookingRewards(updated);
    } catch (error) {
      console.error("[rewards] cancellation refund failed", error);
    }
  }
  // Recurring: after a completed occurrence, schedule the next repeat date.
  if (changes.status === "completed" && updated.mode === "recurring") {
    try {
      await scheduleNextRecurring(updated);
    } catch {
      // Non-fatal: the completed booking stays saved.
    }
  }
  if (changes.status === "cancelled" && actorRole === "customer") {
    await insert("notifications", {
      id: uid("ntf"),
      type: "booking_cancelled",
      title: "Customer cancelled a booking",
      message: `Customer cancelled ${booking.serviceName} booking ${booking.id}.`,
      userId: booking.userId,
      userName: booking.phone || "Customer",
      phone: booking.phone || "",
      platform: "Booking cancellation",
      bookingId: booking.id,
      readAt: null,
      createdAt: Date.now(),
    });
  }
  if (actorRole === "provider" && booking.mode === "scheduled" && changes.status === "dispatched") {
    await insert("notifications", {
      id: uid("ntf"),
      type: "scheduled_provider_unavailable",
      title: "Your scheduled provider is unavailable",
      message: "Your scheduled provider is unavailable. Kaamdaar is finding the next available provider.",
      userId: booking.userId,
      userName: booking.phone || "Customer",
      phone: booking.phone || "",
      platform: "Scheduled booking update",
      bookingId: booking.id,
      readAt: null,
      createdAt: Date.now(),
    });
  }
  if ((changes.date !== undefined || changes.slot !== undefined) && actorRole === "customer") {
    const providerRows = await all<Provider & { fcmTokens?: string[] }>("providers");
    const oldRecipientIds = [...new Set([...(booking.providerId ? [booking.providerId] : []), ...(booking.notifiedIds ?? [])])];
    const oldTokens = providerRows.filter((provider) => oldRecipientIds.includes(provider.id)).flatMap((provider) => provider.fcmTokens ?? []);
    try { await cancelProviderJobOffer(oldTokens, booking.id); }
    catch (error) { console.error("[fcm] rescheduled offer cancellation failed", error); }
    const provider = providerRows.find((row) => row.id === booking.providerId);
    await insert("notifications", {
      id: uid("ntf"),
      type: "scheduled_booking_rescheduled",
      title: "Scheduled booking rescheduled by customer",
      message: `Customer rescheduled ${booking.serviceName} to ${String(changes.date ?? booking.date)} · ${String(changes.slot ?? booking.slot)}.`,
      userId: provider?.id ?? booking.userId,
      userName: provider?.name ?? "Provider",
      phone: provider?.phone ?? "",
      providerId: booking.providerId,
      bookingId: booking.id,
      platform: "Scheduled booking update",
      readAt: null,
      createdAt: Date.now(),
    });
    if (provider?.fcmTokens?.length) {
      try {
        const { sendProviderBookingRescheduled } = await import("../../../../server/fcm");
        await sendProviderBookingRescheduled(provider.fcmTokens, {
          id: booking.id, serviceName: booking.serviceName,
          date: String(changes.date ?? booking.date), slot: String(changes.slot ?? booking.slot),
        });
      } catch (error) {
        console.error("[fcm] scheduled reschedule notification failed", error);
      }
    }
  }

  if (changes.status === "cancelled" && actorRole === "customer") {
    // Send a high-priority event to the assigned Pro and every Pro whose offer
    // was still active when the customer cancelled. This avoids app polling delay.
    const recipientIds = new Set([
      ...(booking.providerId ? [booking.providerId] : []),
      ...(booking.notifiedIds ?? []),
    ]);
    if (recipientIds.size) {
      const providerRows = await all<Provider & { fcmTokens?: string[] }>("providers");
      const tokens = providerRows
        .filter((provider) => recipientIds.has(provider.id))
        .flatMap((provider) => provider.fcmTokens ?? []);
      try {
        await sendProviderBookingCancelled(tokens, {
          id: booking.id,
          serviceName: booking.serviceName,
        });
      } catch (error) {
        // Cancellation remains authoritative even if FCM is temporarily unavailable.
        console.error("[fcm] customer cancellation notification failed", error);
      }
    }
  }
  if (changes.status === "cancelled" && actorRole === "customer") {
    // More than three customer cancellations suspends the account for 15 days.
    try {
      await recordCustomerCancellation(booking.userId);
    } catch (error) {
      console.error("[suspension] could not update customer cancellation count", error);
    }
  }

  if (changes.cancellationRequest && actorRole === "provider") {
    const [customer, provider] = await Promise.all([
      get<{ id: string; firstName?: string; lastName?: string; phone?: string }>("users", booking.userId),
      get<Provider & { phone?: string }>("providers", authenticatedProviderId),
    ]);
    const customerName = [customer?.firstName, customer?.lastName].filter(Boolean).join(" ") || "Customer";
    await insert("notifications", {
      id: uid("ntf"), type: "provider_cancellation_request",
      title: "Provider requested booking cancellation",
      message: `Provider: ${provider?.name || booking.providerName} (${provider?.phone || "mobile unavailable"}). Service: ${booking.serviceName}. Reason: ${String((changes.cancellationRequest as { reason?: string }).reason || "")}. Customer: ${customerName} (${customer?.phone || booking.phone}). Review and contact both parties before cancelling.`,
      userId: booking.userId, userName: customerName, phone: customer?.phone || booking.phone || "",
      providerId: authenticatedProviderId, providerName: provider?.name || booking.providerName,
      providerPhone: provider?.phone || "", serviceName: booking.serviceName,
      cancellationReason: String((changes.cancellationRequest as { reason?: string }).reason || ""),
      platform: "Provider cancellation review", bookingId: booking.id, readAt: null, createdAt: Date.now(),
    });
  }

  if (actorRole === "admin" && changes.status === "cancelled" && booking.cancellationRequest?.status === "pending") {
    await patch("bookings", booking.id, { cancellationRequest: { ...booking.cancellationRequest, status: "approved", reviewedAt: Date.now() } });
    await insert("notifications", {
      id: uid("ntf"), type: "booking_cancelled_by_admin",
      title: "Booking cancelled by Kaamdaar Admin",
      message: `We are sorry. Your ${booking.serviceName} booking has been cancelled after review of the provider's request. Kaamdaar apologises for the inconvenience.`,
      userId: booking.userId, userName: booking.phone || "Customer", phone: booking.phone || "",
      platform: "Booking update", bookingId: booking.id, readAt: null, createdAt: Date.now(),
    });
  }

  if (customerSubmittedPayment && updated.providerId) {
    const provider = await get<Provider & { phone?: string; fcmTokens?: string[] }>("providers", updated.providerId);
    await insert("notifications", {
      id: uid("ntf"),
      type: "payment_verify_pending",
      title: "Customer submitted payment — verify now",
      message: `Customer ne ${String(updated.paymentMethod ?? "").toUpperCase()} se ₹${updated.amount} payment submit kiya hai (booking ${updated.id}). Verify karein ki payment receive ho gaya.`,
      userId: updated.providerId,
      userName: updated.providerName || provider?.name || "Provider",
      phone: provider?.phone || "",
      providerId: updated.providerId,
      providerName: updated.providerName || provider?.name || "Provider",
      platform: "Payment verification",
      bookingId: updated.id,
      readAt: null,
      createdAt: Date.now(),
    });
    if (provider?.fcmTokens?.length) {
      try {
        await sendProviderPaymentVerify(provider.fcmTokens, {
          id: updated.id,
          serviceName: updated.serviceName,
          amount: updated.amount,
          method: updated.paymentMethod,
        });
      } catch (error) {
        console.error("[fcm] payment verify push failed", error);
      }
    }
  }
  if (providerConfirmedPayment) {
    await insert("notifications", {
      id: uid("ntf"),
      type: "payment_verified",
      title: "Payment received — invoice ready",
      message: `${updated.providerName} ne aapka ${String(updated.paymentMethod ?? "").toUpperCase()} payment (₹${updated.amount}) receive karke verify kar diya hai. Ab invoice download ya share kar sakte hain.`,
      userId: updated.userId,
      userName: updated.phone || "Customer",
      phone: updated.phone || "",
      platform: "Booking payment",
      bookingId: updated.id,
      readAt: null,
      createdAt: Date.now(),
    });
  }
  if (changes.paidAt && !booking.paidAt && booking.providerId) {
    const txns = await listWhere<WalletTxn>("walletTxns", { bookingId: booking.id }, (txn) => txn.bookingId === booking.id);
    const alreadyDebited = txns.some((txn) => txn.kind === "commission");
    const commission = Math.max(0, Number(booking.commission ?? 0));
    if (!alreadyDebited && commission > 0) {
      await debitCommission(
        booking.providerId,
        commission,
        `Commission for ${booking.serviceName} · ${booking.id}`,
        { bookingId: booking.id, service: booking.serviceName, serviceCharge: booking.amount, commission },
      );
    }
  }
  // Real customer device pushes for every visible booking update.
  const customerPushes: CustomerPushPayload[] = [];
  const statusMoved = typeof changes.status === "string" && changes.status !== booking.status;
  if (actorRole === "provider" && statusMoved && updated.providerId) {
    const proName = updated.providerName || "Your Pro";
    const service = updated.serviceName || "your service";
    if (updated.status === "accepted") {
      customerPushes.push({
        type: "booking_accepted",
        title: "Provider accepted your booking",
        bookingId: updated.id,
        body: isOnline
          ? `${proName} accepted your ${service} online class. Open the app for class details.`
          : `${proName} accepted your ${service} booking${updated.etaMinutes ? ` and will arrive in about ${updated.etaMinutes} min` : ""}.`,
      });
    } else if (updated.status === "enroute") {
      customerPushes.push({
        type: "booking_enroute",
        title: "Provider is on the way",
        bookingId: updated.id,
        body: `${proName} started for your ${service} booking. Track the live location in the app.`,
      });
    } else if (updated.status === "arrived") {
      customerPushes.push({
        type: "booking_arrived",
        title: "Provider has arrived",
        bookingId: updated.id,
        body: `${proName} reached your location for ${service}. Open the app to see the start code.`,
      });
    } else if (updated.status === "in_progress") {
      customerPushes.push({
        type: "booking_started",
        title: "Service started",
        bookingId: updated.id,
        body: `${service} work has started with ${proName}.`,
      });
    } else if (updated.status === "pending_confirm") {
      customerPushes.push({
        type: "booking_pending_confirm",
        title: "Work completed — share the completion code",
        bookingId: updated.id,
        body: `${proName} marked ${service} complete. Open the app to see the completion code.`,
      });
    } else if (updated.status === "completed") {
      customerPushes.push({
        type: "booking_completed",
        title: "Booking completed",
        bookingId: updated.id,
        body: `${service} is complete. Please complete the payment and share your review.`,
      });
    }
  }
  if (actorRole === "provider" && booking.mode === "scheduled" && changes.status === "dispatched") {
    customerPushes.push({
      type: "scheduled_provider_unavailable",
      title: "Your scheduled provider is unavailable",
      bookingId: booking.id,
      body: "Your scheduled provider is unavailable. Kaamdaar is finding the next available provider.",
    });
  }
  if (actorRole === "admin" && statusMoved && updated.status === "cancelled") {
    customerPushes.push({
      type: "booking_cancelled_by_admin",
      title: "Booking cancelled by Kaamdaar Admin",
      bookingId: updated.id,
      body: `Your ${updated.serviceName || "service"} booking was cancelled after review. We are sorry for the inconvenience.`,
    });
  }
  if (providerConfirmedPayment) {
    const method = String(updated.paymentMethod ?? "").toUpperCase();
    customerPushes.push({
      type: "payment_verified",
      title: "Payment received — invoice ready",
      bookingId: updated.id,
      body: `${updated.providerName || "Your Pro"} received your ${method} payment of ₹${updated.amount}. The invoice is ready to download.`,
    });
  }
  if (actorRole === "customer" && (changes.date !== undefined || changes.slot !== undefined)) {
    customerPushes.push({
      type: "scheduled_booking_rescheduled",
      title: "Booking rescheduled",
      bookingId: updated.id,
      body: `${updated.serviceName || "Your booking"} is now set for ${String(updated.date ?? booking.date)} · ${String(updated.slot ?? booking.slot)}.`,
    });
  }
  if (changes.cancellationRequest && actorRole === "provider") {
    customerPushes.push({
      type: "provider_cancellation_request",
      title: "Provider requested cancellation",
      bookingId: updated.id,
      body: `${updated.providerName || "Your Pro"} requested to cancel ${updated.serviceName || "your booking"}. Kaamdaar support will review it.`,
    });
  }
  for (const payload of customerPushes) {
    try {
      const result = await notifyCustomerPush(updated.userId, payload);
      if (result.failed > 0 && result.sent === 0) {
        console.error("[fcm] customer push not delivered", payload.type, result.errors.join("; "));
      }
    } catch (error) {
      console.error("[fcm] customer push failed", payload.type, error);
    }
  }

  if (actorRole === "provider") {
    const { startOtp: _startOtp, completeOtp: _completeOtp, additionalWorkOtp: _additionalWorkOtp, ...safeBooking } = updated;
    return NextResponse.json({ booking: safeBooking, serverNow: Date.now() });
  }
  return NextResponse.json({ booking: updated, serverNow: Date.now() });
}