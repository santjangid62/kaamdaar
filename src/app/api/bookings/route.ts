/**
 * Bookings. GET lists a user's bookings (?providerId=… returns a Pro's inbox:
 * allotted + still-notified dispatches, ?status= filters); POST creates one — the server
 * assigns the id and recomputes the 10% commission from settings, so the
 * client can never set those itself.
 */
import { NextResponse } from "next/server";
import { all, get, insert, listWhere, patch, ready, uid } from "../../../server/db";
import { commissionRate, gstConfig } from "../../../server/settings";
import { calculateBill, commissionOnBase } from "../../../lib/billing";
import { couponCodeOf, incrementCouponUsage, validateCouponCode } from "../../../server/coupons";
import { isPointServiceable, SERVICE_UNAVAILABLE_MESSAGE } from "../../../server/service-areas";
import type { Coupon } from "../../../lib/types";
import type { Address, Booking, GeoPoint, Provider, Service } from "../../../lib/types";
import { matchOnlineProviders, matchProvidersInRings } from "../../../lib/match";
import { amountForTier, priceForTier } from "../../../lib/pricing";
import type { BookingMode, ServiceDeliveryMode, TierPreference } from "../../../lib/types";
import { tryH3Cell } from "../../../lib/h3";
import { inc } from "../../../server/metrics";
import { newEvent } from "../../../server/events";
import { advanceProviderDispatch } from "../../../server/dispatch";
import { scheduleNextRecurring } from "../../../server/recurring";
import { quoteRedemption, redemptionPatch, type RewardAccount } from "../../../server/rewards";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../server/firebase-auth";
import { generateOtp } from "../../../lib/dispatch";
import { migrateLegacyBlockedIfNeeded, refreshAccountStatus, type CustomerAccount } from "../../../server/suspension";
import { getServices } from "../../../server/catalog";
import { checkRateLimit } from "../../../server/security";

function pointFrom(value: unknown): GeoPoint | null {
  if (!value || typeof value !== "object") return null;
  const point = value as { lat?: unknown; lng?: unknown };
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** Booking location: the live point the customer is at, else the address pin. */
function resolveOrigin(body: Partial<Booking>): GeoPoint | null {
  return pointFrom(body.originPoint) ?? pointFrom(body.address);
}

function cleanAddress(raw: unknown): Address | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const addr = raw as Record<string, unknown>;
  const lat = Number(addr.lat);
  const lng = Number(addr.lng);
  const address: Address = {
    id: String(addr.id ?? "live").trim().slice(0, 80) || "live",
    label: String(addr.label ?? "Location").trim().slice(0, 60) || "Location",
    line1: String(addr.line1 ?? "").trim().slice(0, 250),
    line2: String(addr.line2 ?? "").trim().slice(0, 250),
    city: String(addr.city ?? "").trim().slice(0, 100),
    pincode: String(addr.pincode ?? "").replace(/\D/g, "").slice(0, 6),
  };
  if (Number.isFinite(lat) && Math.abs(lat) <= 90) address.lat = lat;
  if (Number.isFinite(lng) && Math.abs(lng) <= 180) address.lng = lng;
  const state = String(addr.state ?? "").trim().slice(0, 80);
  const area = String(addr.area ?? "").trim().slice(0, 100);
  if (state) address.state = state;
  if (area) address.area = area;
  return address;
}

// live dispatch inbox — never cached, the mobile apps poll it every few seconds
export const instant = false;

type BookingRequestBody = Partial<Booking> & {
  /** Extra top-level services booked together in one visit. */
  extraServiceIds?: string[];
  contactName?: string;
  contactPhone?: string;
  bookFor?: string;
  recurringDays?: string[];
  recurringUntil?: string;
  useRewards?: boolean;
  rewardsToUse?: number;
};

export async function GET(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (!identity.role || !identity.accountId) {
    return NextResponse.json({ error: "A valid signed-in session is required" }, { status: 401 });
  }
  const url = new URL(req.url);
  const userId = url.searchParams.get("userId");
  const providerId = url.searchParams.get("providerId");
  const status = url.searchParams.get("status");

  if (!userId && !providerId) {
    return NextResponse.json({ error: "userId or providerId is required" }, { status: 400 });
  }

  let professional: (Provider & { activeBookingId?: string }) | null = null;
  let bookingSnapshot: Booking[];
  if (providerId) {
    if (identity.role !== "provider" || identity.accountId !== providerId) {
      return NextResponse.json({ error: "Not your provider account" }, { status: 403 });
    }
    professional = await get<Provider & { activeBookingId?: string }>("providers", providerId);
    if (!professional) {
      return NextResponse.json({ error: "Not your provider account" }, { status: 403 });
    }
    bookingSnapshot = await listWhere<Booking>(
      "bookings",
      { $or: [{ providerId }, { notifiedIds: providerId }, { missedProviderIds: providerId }, { rejectedProviderIds: providerId }] },
      (b) => b.providerId === providerId ||
        (b.notifiedIds ?? []).includes(providerId) ||
        (b.missedProviderIds ?? []).includes(providerId) ||
        (b.rejectedProviderIds ?? []).includes(providerId),
    );
  } else {
    if (identity.role !== "customer" || identity.accountId !== userId) {
      return NextResponse.json({ error: "Not your customer account" }, { status: 403 });
    }
    bookingSnapshot = await listWhere<Booking>("bookings", { userId: userId as string }, (b) => b.userId === userId);
  }

  // Customer polling is also the OTP renewal trigger. Rotate only while the
  // matching verification stage is active; provider responses never expose codes.
  if (!providerId) {
    const now = Date.now();
    for (const booking of bookingSnapshot) {
      if (booking.userId !== userId) continue;
      if (booking.status === "arrived" &&
          (!booking.startOtpExpiresAt || booking.startOtpExpiresAt <= now)) {
        const startOtp = generateOtp();
        const startOtpExpiresAt = now + 5 * 60_000;
        await patch("bookings", booking.id, { startOtp, startOtpExpiresAt });
        booking.startOtp = startOtp;
        booking.startOtpExpiresAt = startOtpExpiresAt;
      } else if (booking.status === "pending_confirm" &&
          (!booking.completeOtpExpiresAt || booking.completeOtpExpiresAt <= now)) {
        const completeOtp = generateOtp();
        const completeOtpExpiresAt = now + 5 * 60_000;
        await patch("bookings", booking.id, { completeOtp, completeOtpExpiresAt });
        booking.completeOtp = completeOtp;
        booking.completeOtpExpiresAt = completeOtpExpiresAt;
      }
    }
  }

  const relevantDispatches = bookingSnapshot.filter((b) =>
    b.status === "dispatched" && !b.dispatchFailedAt &&
    (providerId
      ? (b.notifiedIds ?? []).includes(providerId)
      : b.userId === userId),
  );
  await Promise.all(relevantDispatches.map((b) => advanceProviderDispatch(b.id)));

  // Customers see their own bookings. Pros see assigned, current, missed and
  // explicitly rejected offers so their history remains available.
  const rows = bookingSnapshot
    .filter((b) => !status || b.status === status)
    .filter((b) => b.status !== "dispatched" || !b.offerExpiresAt || b.offerExpiresAt > Date.now() ||
      (Boolean(providerId) && ((b.missedProviderIds ?? []).includes(providerId as string) || (b.rejectedProviderIds ?? []).includes(providerId as string))))
    .sort((a, b) => b.createdAt - a.createdAt);

  const providerBusy = Boolean(professional?.activeBookingId) || Boolean(providerId && rows.some((b) =>
    b.providerId === providerId && ["accepted", "enroute", "arrived", "in_progress"].includes(b.status)
  ));
  const visibleRows = providerId
    ? rows
        // Hide only a live offer while the Pro is already working. Keep the
        // provider's own missed/rejected history visible in every state.
        .filter((b) => !(providerBusy && b.status === "dispatched" &&
          (b.notifiedIds ?? []).includes(providerId) &&
          !(b.missedProviderIds ?? []).includes(providerId) &&
          !(b.rejectedProviderIds ?? []).includes(providerId)))
        .map(({ startOtp: _startOtp, completeOtp: _completeOtp, additionalWorkOtp: _additionalWorkOtp, ...safe }) => safe)
    : rows;
  // Hydrate the assigned Pro's UPI QR on older accepted bookings so the
  // customer can always see it as soon as UPI payment is selected.
  let hydrated = visibleRows;
  if (!providerId && hydrated.some((b) => b.providerProfile && !b.providerProfile.upiQrCode)) {
    const providerRows = await all<Provider>("providers");
    hydrated = hydrated.map((b) => {
      if (!b.providerProfile || b.providerProfile.upiQrCode) return b;
      const row = providerRows.find((p) => p.id === b.providerProfile?.id);
      if (!row || (!row.upiQrCode && !row.upiId)) return b;
      return { ...b, providerProfile: { ...b.providerProfile, upiQrCode: row.upiQrCode, upiId: row.upiId } };
    });
  }
  return NextResponse.json({ bookings: hydrated, serverNow: Date.now() });
}

export async function POST(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (identity.role !== "customer" || !identity.accountId) {
    return NextResponse.json({ error: "Customer account required" }, { status: 403 });
  }
  let body: BookingRequestBody;
  try {
    body = (await req.json()) as BookingRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const found = await get<{ id: string; phone?: string; status?: string; firstName?: string; lastName?: string }>("users", identity.accountId);
  if (!found || found.status === "deleted" ||
      (found.phone && normalizeIndianPhone(found.phone) !== identity.phone)) {
    return NextResponse.json({ error: "Customer account not available" }, { status: 403 });
  }
  // Old-rule cancellation blocks move to a 15-day suspension first.
  const prepared = await migrateLegacyBlockedIfNeeded(found as unknown as CustomerAccount);
  if (prepared.status === "blocked") {
    return NextResponse.json({ error: "Customer account not available" }, { status: 403 });
  }
  // An expired suspension lifts automatically; an active one blocks new bookings.
  const user = await refreshAccountStatus(prepared);
  if (user.status === "suspended") {
    const until = Number(user.suspendedUntil ?? 0);
    const untilText = until ? new Date(until).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "";
    return NextResponse.json({
      error: `Your account is temporarily suspended${untilText ? ` until ${untilText}` : ""} because you cancelled more than three bookings. Open your dashboard and click "Unsuspend my account" to request reactivation.`,
      code: "CUSTOMER_ACCOUNT_SUSPENDED",
      suspendedUntil: until || undefined,
    }, { status: 403 });
  }
  const userId = user.id;
  const bookingLimit = checkRateLimit(`booking:${userId}`, 20, 10 * 60_000);
  if (!bookingLimit.ok) {
    return NextResponse.json(
      { error: "Too many booking attempts. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(bookingLimit.retryAfterSec) } },
    );
  }
  const idempotencyKey = String(req.headers.get("idempotency-key") ?? "").trim().slice(0, 128);
  if (idempotencyKey) {
    const cached = (await listWhere<{ id: string; userId: string; key: string; body: unknown }>(
      "idempotencyKeys",
      { userId, key: idempotencyKey },
      (row) => row.userId === userId && row.key === idempotencyKey,
    ))[0];
    if (cached) {
      return NextResponse.json(cached.body, { status: 200 });
    }
  }
  const safeAddressInput = cleanAddress(body.address);
  if (!body.serviceId) {
    return NextResponse.json({ error: "serviceId is required" }, { status: 422 });
  }

  const catalogue = await getServices(true);
  const requestedId = String(body.serviceId ?? "").trim().slice(0, 120);
  let parentService = catalogue.find((s) => s.id === requestedId && !s.parent && s.active !== false);
  // Fall back: a sub-service or a slightly different id (whitespace/case) should
  // still resolve to its main service instead of failing the booking.
  if (!parentService) {
    const anyMatch = catalogue.find((s) => s.id.toLowerCase() === requestedId.toLowerCase());
    if (anyMatch) {
      const mainId = anyMatch.parent ? String(anyMatch.parent).trim() : anyMatch.id;
      parentService = catalogue.find((s) => s.id === mainId && s.active !== false) ?? anyMatch;
    }
  }
  if (!parentService || parentService.active === false) return NextResponse.json({ error: "Selected main service is unavailable" }, { status: 422 });
  const deliveryMode: ServiceDeliveryMode = parentService.deliveryMode === "online" ? "online" : "onsite";
  const isOnline = deliveryMode === "online";
  const safeAddress = safeAddressInput ?? (isOnline
    ? { id: "online", label: "Online session", line1: "Online video session", city: "Online", pincode: "" }
    : null);
  if (!safeAddress) {
    return NextResponse.json({ error: "serviceId and address are required" }, { status: 422 });
  }
  const requestedIds = Array.isArray(body.selectedSubServiceIds)
    ? [...new Set(body.selectedSubServiceIds.map((sid) => String(sid ?? "").trim()).filter(Boolean))].slice(0, 30)
    : [];
  const selectedSubs = requestedIds.map((sid) => catalogue.find((s) => s.id === sid && s.parent === parentService.id && s.active !== false));
  if (selectedSubs.some((s) => !s)) return NextResponse.json({ error: "One or more selected add-on services are invalid" }, { status: 422 });
  // Multiple different services can be booked together in one visit.
  const extraServiceIds = Array.isArray(body.extraServiceIds)
    ? [...new Set(body.extraServiceIds.map((sid) => String(sid ?? "").trim()).filter(Boolean))]
        .filter((sid) => sid !== parentService.id && !requestedIds.includes(sid))
        .slice(0, 10)
    : [];
  const extraServices = extraServiceIds.map((sid) => catalogue.find((s) => s.id === sid && !s.parent && s.active !== false));
  if (extraServices.some((s) => !s)) return NextResponse.json({ error: "One or more additional services are invalid" }, { status: 422 });
  const selectedRows = [parentService, ...selectedSubs.filter(Boolean) as Service[], ...extraServices.filter(Boolean) as Service[]];
  const requestedTier = String(body.tierPreference ?? "both");
  const tierPreference: TierPreference =
    requestedTier === "premium" || requestedTier === "regular" ? requestedTier : "both";
  // A premium-only request charges the Premium rate; a "both" request starts at
  // the base rate and is re-priced if a Premium Pro accepts (see the PATCH route).
  const pricedTier = tierPreference === "premium" ? "premium" as const : "regular" as const;
  const amount = amountForTier(selectedRows, pricedTier);
  const couponCodeInput = String(body.couponCode ?? "").trim().slice(0, 60);
  let couponRow: Coupon | null = null;
  let discount = 0;
  if (couponCodeInput) {
    const result = await validateCouponCode(couponCodeInput, {
      amount,
      serviceIds: selectedRows.map((s) => s.id),
      categoryIds: selectedRows.map((s) => String(s.categoryId ?? "")).filter(Boolean),
      categoryNames: selectedRows.map((s) => String(s.category ?? "")).filter(Boolean),
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.reason ?? "Coupon code is not valid" }, { status: 422 });
    }
    couponRow = result.coupon;
    discount = result.discount;
  }
  // Kaamdaar Plus subscribers get 10% off all bookings.
  const subscription = (user as unknown as { subscriptionPlan?: { active?: boolean; expiresAt?: number } }).subscriptionPlan;
  const subscriptionActive = Boolean(subscription?.active) && Number(subscription?.expiresAt ?? 0) > Date.now();
  const subscriptionDiscount = subscriptionActive ? Math.round(amount * 0.10) : 0;
  // Reward points: 1 point = ₹1, usable up to 20% of the service amount.
  // Creating a booking deducts only redeemed points; the referral 3-booking
  // window advances on real completed bookings (see server/rewards.ts).
  const maxRewardDiscount = Math.min(
    Math.round(amount * 0.2),
    Math.max(0, amount - discount - subscriptionDiscount),
  );
  const rewardAccount = user as unknown as RewardAccount;
  const { used: rewardsUsed, referralUsed: referralPointsUsed } =
    quoteRedemption(rewardAccount, maxRewardDiscount, body.useRewards === true);
  const buildRewardsPatch = (bookingId: string): Record<string, unknown> =>
    redemptionPatch(rewardAccount, rewardsUsed, referralPointsUsed, bookingId);
  const totalDiscount = Math.min(amount, discount + subscriptionDiscount + rewardsUsed);
  const bill = calculateBill(amount, totalDiscount, await gstConfig());
  const durationMinutes = selectedRows.reduce((sum, s) => sum + Math.max(0, Number((s as Service & { durationMinutes?: number }).durationMinutes) || (() => {
    const matches = String(s.duration ?? "").match(/\d+/g) ?? [];
    return matches.length ? Math.round(matches.map(Number).reduce((a,b)=>a+b,0) / matches.length) : 0;
  })()), 0);
  const serviceItems = selectedRows.map((s) => ({
    id: s.id, name: s.name, price: priceForTier(s, pricedTier),
    durationMinutes: Math.max(0, Number((s as Service & { durationMinutes?: number }).durationMinutes) || (() => {
      const matches = String(s.duration ?? "").match(/\d+/g) ?? [];
      return matches.length ? Math.round(matches.map(Number).reduce((a,b)=>a+b,0) / matches.length) : 0;
    })()),
  }));
  const combinedServiceName = selectedRows.map((s) => s.name).join(" + ");

  // The customer never picks a Pro and never supplies the notify list. The
  // server builds a 5 km service-provider queue and progressively notifies
  // each 1 km ring for up to five minutes. First accept wins.
  const origin = isOnline ? null : resolveOrigin({ originPoint: body.originPoint, address: safeAddress });
  if (!isOnline) {
    if (!origin) {
      return NextResponse.json(
        { error: "A location is required to find nearby professionals" },
        { status: 422 },
      );
    }
    const serviceable = await isPointServiceable({
      lat: origin.lat,
      lng: origin.lng,
      city: safeAddress.city,
      state: safeAddress.state,
      district: safeAddress.city,
      pincode: safeAddress.pincode,
      area: safeAddress.area,
    });
    if (!serviceable) {
      return NextResponse.json(
        { error: SERVICE_UNAVAILABLE_MESSAGE, code: "OUTSIDE_SERVICE_AREA" },
        { status: 422 },
      );
    }
  }

  const requestedMode: BookingMode = body.mode === "scheduled" ? "scheduled" : body.mode === "recurring" ? "recurring" : "instant";
  const date = String(body.date ?? "").trim().slice(0, 20);
  const slot = String(body.slot ?? "ASAP").trim().slice(0, 40) || "ASAP";
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : "";
  // Book for someone else: the contact person at the address gets the Pro's call.
  const bookFor = body.bookFor === "other" ? "other" : "self";
  const contactName = bookFor === "other" ? String(body.contactName ?? "").trim().slice(0, 80) : "";
  const contactPhoneRaw = String(body.contactPhone ?? "").replace(/\D/g, "");
  const contactPhone = bookFor === "other" ? contactPhoneRaw.slice(-10) : "";
  if (bookFor === "other") {
    if (contactName.length < 2) {
      return NextResponse.json({ error: "Enter the name of the person who will be at the address" }, { status: 422 });
    }
    if (!/^[6-9][0-9]{9}$/.test(contactPhone)) {
      return NextResponse.json({ error: "Enter a valid 10-digit mobile number for the contact person" }, { status: 422 });
    }
  }
  // Recurring booking: repeat on the selected weekdays.
  const recurringDays = requestedMode === "recurring" && Array.isArray(body.recurringDays)
    ? [...new Set(body.recurringDays.map((d) => String(d ?? "").toLowerCase().slice(0, 3)).filter((d) => ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].includes(d)))].slice(0, 7)
    : [];
  if (requestedMode === "recurring" && recurringDays.length === 0) {
    return NextResponse.json({ error: "Select at least one repeat day for a recurring booking" }, { status: 422 });
  }
  const recurringUntil = requestedMode === "recurring" && /^\d{4}-\d{2}-\d{2}$/.test(String(body.recurringUntil ?? ""))
    ? String(body.recurringUntil)
    : undefined;
  const bookingExtras = {
    bookFor,
    contactName: contactName || undefined,
    contactPhone: contactPhone || undefined,
    extraServiceIds,
    recurringDays: recurringDays.length ? recurringDays : undefined,
    recurringUntil,
    subscriptionDiscount,
    rewardsUsed,
    referralPointsUsed,
    couponDiscount: discount,
    tipAmount: 0,
  };

  if (requestedMode === "scheduled") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !slot || slot === "ASAP") {
      return NextResponse.json({ error: "A valid date and scheduled time slot are required" }, { status: 422 });
    }
    const slotMatch = slot.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
    if (!slotMatch) return NextResponse.json({ error: "Invalid scheduled time slot" }, { status: 422 });
    let hour = Number(slotMatch[1]);
    const minute = Number(slotMatch[2] ?? 0);
    const meridiem = slotMatch[3]?.toUpperCase();
    if (minute > 59 || hour > 23 || (meridiem && (hour < 1 || hour > 12))) {
      return NextResponse.json({ error: "Invalid scheduled time slot" }, { status: 422 });
    }
    if (meridiem === "AM" && hour === 12) hour = 0;
    if (meridiem === "PM" && hour !== 12) hour += 12;
    const scheduledAt = new Date(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`).getTime();
    if (!Number.isFinite(scheduledAt) || scheduledAt <= Date.now() + 2 * 60 * 60_000) {
      return NextResponse.json({ error: "Scheduled bookings must be at least 2 hours in the future" }, { status: 422 });
    }
    const rate = await commissionRate();
    const booking = await insert("bookings", {
      address: safeAddress,
      mode: "scheduled",
      date,
      slot,
      notes,
      ...bookingExtras,
      userId,
      providerId: "",
      providerName: "",
      providerProfile: undefined,
      providerPoint: undefined,
      phone: (user as { phone?: string }).phone ?? "",
      serviceId: parentService.id,
      serviceName: combinedServiceName,
      deliveryMode,
      selectedSubServiceIds: requestedIds,
      serviceItems,
      durationMinutes,
      duration: durationMinutes ? `${durationMinutes} min` : "—",
      subtotal: bill.subtotal,
      discount: bill.discount,
      couponCode: couponRow ? couponCodeOf(couponRow) : undefined,
      couponName: couponRow?.name ?? undefined,
      taxableAmount: bill.taxableAmount,
      cgst: bill.cgst,
      sgst: bill.sgst,
      totalGst: bill.totalGst,
      grandTotal: bill.grandTotal,
      amount: bill.grandTotal,
      paymentStatus: "unpaid",
      commission: commissionOnBase(bill.taxableAmount, rate),
      status: "scheduled",
      tierPreference,
      createdAt: Date.now(),
      scheduledAt,
      scheduledAssignmentAt: scheduledAt - 5 * 60 * 60_000,
      scheduledAssignmentStatus: "waiting",
      notifiedIds: [],
      dispatchQueueIds: [],
      dispatchCursor: 0,
      missedProviderIds: [],
      rejectedProviderIds: [],
      providerOfferHistory: [],
      originPoint: origin ?? undefined,
      originH3Cell: origin ? tryH3Cell(origin.lat, origin.lng) : undefined,
      events: [newEvent("customer", "created", `Scheduled booking confirmed for ${date} · ${slot}; provider assignment will begin 5 hours before the slot`, { status: "scheduled" })],
    } as unknown as Record<string, unknown>);
    await insert("notifications", {
      id: `ntf_${booking.id}_scheduled`,
      type: "scheduled_booking_confirmed",
      title: "Your scheduled booking is confirmed",
      message: `Your ${combinedServiceName} booking is confirmed for ${date} · ${slot}. We will assign a provider 5 hours before your slot.`,
      userId,
      userName: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.phone || "Customer",
      phone: user.phone ?? "",
      platform: "Scheduled booking",
      bookingId: booking.id,
      readAt: null,
      createdAt: Date.now(),
    });
    if (couponRow) await incrementCouponUsage(couponRow);
    {
      const rewardsPatch = buildRewardsPatch(booking.id);
      if (Object.keys(rewardsPatch).length) await patch("users", userId, rewardsPatch);
    }
    try {
      const { notifyCustomerPush } = await import("../../../server/fcm");
      await notifyCustomerPush(userId, {
        type: "scheduled_booking_confirmed",
        title: "Your scheduled booking is confirmed",
        body: `Your ${combinedServiceName} booking is confirmed for ${date} · ${slot}. We will assign a provider 5 hours before your slot.`,
        bookingId: booking.id,
      });
    } catch (error) {
      console.error("[fcm] scheduled booking push failed", error);
    }
    inc("bookings.created.scheduled");
    return NextResponse.json({ booking, scheduled: true, providerAssignmentAt: scheduledAt - 5 * 60 * 60_000 });
  }

  const providers = await listWhere<Provider & { activeBookingId?: string; fcmTokens?: string[] }>(
    "providers",
    { verified: true },
    (provider) => provider.verified === true,
  );
  // Build the service-specific 5 km candidate queue. Availability, GPS freshness,
  // wallet and FCM tokens are rechecked when each one-kilometre ring opens.
  const serviceableProviderIds = new Set<string>();
  if (!isOnline) {
    await Promise.all(providers.map(async (provider) => {
      if (await isPointServiceable({ lat: provider.lat, lng: provider.lng })) serviceableProviderIds.add(provider.id);
    }));
  }
  const candidates = isOnline
    ? matchOnlineProviders(
        providers.filter((provider) => provider.verified === true),
        parentService.id,
        tierPreference,
      )
    : matchProvidersInRings(
        providers.filter((provider) => serviceableProviderIds.has(provider.id) && provider.verified === true),
        parentService.id,
        origin,
        tierPreference,
      );
  // No nearby Pro right now is not a dead end: the booking is still created
  // with its full details so the customer can see it and the 5-minute search
  // window continues. If nobody accepts, dispatch marks it "No Provider Found".
  const rate = await commissionRate();
  const now = Date.now();
  const dispatchDeadlineAt = now + 5 * 60_000;

  // Keep the booking alive for the full five-minute search window even when
  // no Pro is available at creation time; the dispatcher rechecks availability.
  const booking = await insert("bookings", {
    address: safeAddress,
    mode: requestedMode,
    date,
    slot,
    notes,
    ...bookingExtras,
    userId,
    // nobody is assigned at creation — a Pro must accept the offer first
    providerId: "",
    providerName: "",
    providerProfile: undefined,
    providerPoint: undefined,
    phone: (user as { phone?: string }).phone ?? "",
    serviceId: parentService.id,
    serviceName: combinedServiceName,
    deliveryMode,
    selectedSubServiceIds: requestedIds,
    serviceItems,
    durationMinutes,
    duration: durationMinutes ? `${durationMinutes} min` : "—",
    subtotal: bill.subtotal,
    discount: bill.discount,
    couponCode: couponRow ? couponCodeOf(couponRow) : undefined,
    couponName: couponRow?.name ?? undefined,
    taxableAmount: bill.taxableAmount,
    cgst: bill.cgst,
    sgst: bill.sgst,
    totalGst: bill.totalGst,
    grandTotal: bill.grandTotal,
    amount: bill.grandTotal,
    tierPreference,
    paymentStatus: "unpaid",
    commission: commissionOnBase(bill.taxableAmount, rate),
    status: "dispatched",
    createdAt: now,
    // Dispatcher opens the 1 km ring immediately, then expands every 60 seconds.
    offerExpiresAt: now,
    notifiedIds: [],
    dispatchRingIds: [],
    dispatchQueueIds: candidates.map((match) => match.provider.id),
    dispatchCursor: 0,
    dispatchStartedAt: now,
    dispatchDeadlineAt,
    dispatchRingKm: 0,
    dispatchNotifiedTotal: 0,
    missedProviderIds: [],
    rejectedProviderIds: [],
    providerOfferHistory: [],
    dispatchRadiusKm: 0,
    dispatchedAt: now,
    originPoint: origin ?? undefined,
    originH3Cell: origin ? tryH3Cell(origin.lat, origin.lng) : undefined,
    // first line of the audit trail the Admin log reads
    events: [
      newEvent(
        "customer",
        "created",
        `Booking created; progressive 1 km provider search started across a 5 km candidate radius`,
        { status: "dispatched" },
      ),
    ],
  } as unknown as Record<string, unknown>);

  // Start the first one-kilometre ring immediately; later rings advance
  // from customer/provider polling and explicit provider rejections.
  if (couponRow) await incrementCouponUsage(couponRow);
  {
    const rewardsPatch = buildRewardsPatch(booking.id);
    if (Object.keys(rewardsPatch).length) await patch("users", userId, rewardsPatch);
  }
  await advanceProviderDispatch(booking.id);
  inc("bookings.created.instant");
  const currentBooking = await get<Booking>("bookings", booking.id) ?? booking;
  try {
    const { notifyCustomerPush } = await import("../../../server/fcm");
    await notifyCustomerPush(userId, {
      type: "booking_created",
      title: requestedMode === "recurring" ? "Recurring booking started" : "Booking request sent",
      body: `We are finding a nearby Pro for ${combinedServiceName}. You will get an update when a Pro accepts.`,
      bookingId: currentBooking.id,
      ttlSeconds: 300,
    });
  } catch (error) {
    console.error("[fcm] booking created push failed", error);
  }
  if (requestedMode === "recurring") {
    // Schedule the first next repeat occurrence as a normal scheduled booking.
    try {
      await scheduleNextRecurring(currentBooking);
    } catch {
      // Non-fatal: the current booking is already created.
    }
  }

  // Persist real catalogue demand so homepage ranking learns from actual bookings.
  const serviceRow = await get<{ id: string; bookingCount?: number }>("services", parentService.id);
  if (serviceRow) {
    await patch("services", serviceRow.id, { bookingCount: Number(serviceRow.bookingCount ?? 0) + 1, lastBookedAt: now });
  }

  const responseBody = {
    booking: currentBooking,
    dispatch: {
      notified: Array.isArray(currentBooking.notifiedIds) ? currentBooking.notifiedIds.length : 0,
      notifiedTotal: currentBooking.dispatchNotifiedTotal ?? 0,
      queued: candidates.length,
      dispatchWindowSeconds: 40,
      searchWindowSeconds: 300,
      radiusKm: currentBooking.dispatchRingKm ?? 1,
      ring: currentBooking.dispatchRingKm ?? 1,
    },
  };
  if (idempotencyKey) {
    try {
      await insert("idempotencyKeys", {
        userId,
        key: idempotencyKey,
        bookingId: currentBooking.id,
        body: responseBody,
        createdAt: Date.now(),
      });
    } catch (error) {
      console.error("[idempotency] could not persist key", error);
    }
  }
  return NextResponse.json(responseBody);
}
