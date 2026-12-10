/**
 * Bookings. GET lists a user's bookings (?providerId=… returns a Pro's inbox:
 * allotted + still-notified dispatches, ?status= filters); POST creates one — the server
 * assigns the id and recomputes the 10% commission from settings, so the
 * client can never set those itself.
 */
import { NextResponse } from "next/server";
import { all, insert, patch, ready } from "../../../server/db";
import { commissionRate } from "../../../server/settings";
import type { Booking, GeoPoint, Provider, Service } from "../../../lib/types";
import { findNearbyProvidersInRings } from "../../../server/geo";
import { h3CellForPoint, PROVIDER_H3_RESOLUTION } from "../../../lib/h3";
import { isInsideJaipur } from "../../../lib/areas";
import { newEvent } from "../../../server/events";
import { advanceProviderDispatch } from "../../../server/dispatch";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../server/firebase-auth";
import { etaMinutes, generateOtp } from "../../../lib/dispatch";
import { dispatchCandidateScore, getOsrmTableEtasMinutes } from "../../../server/routing";
import { isInsideConfiguredServiceArea, serviceAreaPolygonEnforcementEnabled } from "../../../server/service-areas";

/** Booking location: the live point the customer is at, else the address pin. */
function resolveOrigin(body: Partial<Booking>): GeoPoint | null {
  const point = body.originPoint;
  if (point && Number.isFinite(point.lat) && Number.isFinite(point.lng)) {
    return { lat: point.lat, lng: point.lng };
  }
  const addr = body.address;
  if (addr && Number.isFinite(addr.lat) && Number.isFinite(addr.lng)) {
    return { lat: addr.lat as number, lng: addr.lng as number };
  }
  return null;
}

// live dispatch inbox — never cached, the mobile apps poll it every few seconds
export const instant = false;

export async function GET(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  const url = new URL(req.url);
  const userId = url.searchParams.get("userId");
  const providerId = url.searchParams.get("providerId");
  const status = url.searchParams.get("status");

  if (!userId && !providerId) {
    return NextResponse.json({ error: "userId or providerId is required" }, { status: 400 });
  }

  const [users, providers] = await Promise.all([
    all<{ id: string; phone?: string }>("users"),
    all<Provider & { phone?: string }>("providers"),
  ]);
  const customer = users.find((u) => normalizeIndianPhone(u.phone ?? "") === identity.phone);
  const professional = providers.find((p) => p.id === providerId && normalizeIndianPhone(p.phone ?? "") === identity.phone);
  if (providerId) {
    if (!professional || professional.id !== providerId) {
      return NextResponse.json({ error: "Not your provider account" }, { status: 403 });
    }
  } else if (!customer || customer.id !== userId) {
    return NextResponse.json({ error: "Not your customer account" }, { status: 403 });
  }

  // Polling is the lightweight scheduler for sequential dispatch. The customer
  // tracking page and provider inbox both poll this endpoint every few seconds.
  // Read the bookings collection once per poll. Both the dispatch scheduler
  // and the inbox response derive from this same snapshot; the previous code
  // performed two full collection scans on every 5-second mobile poll.
  const bookingSnapshot = await all<Booking>("bookings");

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
    .filter((b) =>
      providerId
        ? b.providerId === providerId ||
          (b.notifiedIds ?? []).includes(providerId) ||
          (b.missedProviderIds ?? []).includes(providerId) ||
          (b.rejectedProviderIds ?? []).includes(providerId)
        : b.userId === userId,
    )
    .filter((b) => !status || b.status === status)
    .filter((b) => b.status !== "dispatched" || !b.offerExpiresAt || b.offerExpiresAt > Date.now() ||
      (providerId && ((b.missedProviderIds ?? []).includes(providerId) || (b.rejectedProviderIds ?? []).includes(providerId))))
    .sort((a, b) => b.createdAt - a.createdAt);

  const providerBusy = Boolean(
    professional && (professional as Provider & { activeBookingId?: string }).activeBookingId
  ) || (providerId && rows.some((b) =>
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
  return NextResponse.json({ bookings: visibleRows });
}

export async function POST(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  let body: Partial<Booking>;
  try {
    body = (await req.json()) as Partial<Booking>;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const users = await all<{ id: string; phone?: string; status?: string; firstName?: string; lastName?: string }>("users");
  const user = users.find((u) => normalizeIndianPhone(u.phone ?? "") === identity.phone);
  if (!user || user.status === "blocked" || user.status === "deleted") {
    return NextResponse.json({ error: "Customer account not available" }, { status: 403 });
  }
  const userId = user.id;
  if (!body.serviceId || !body.address) {
    return NextResponse.json({ error: "serviceId and address are required" }, { status: 422 });
  }

  const catalogue = await all<Service & { parent?: string; active?: boolean; durationMinutes?: number }>("services");
  const parentService = catalogue.find((s) => s.id === body.serviceId && !s.parent && s.active !== false);
  if (!parentService) return NextResponse.json({ error: "Selected main service is unavailable" }, { status: 422 });
  const requestedIds = Array.isArray(body.selectedSubServiceIds) ? [...new Set(body.selectedSubServiceIds)] : [];
  const selectedSubs = requestedIds.map((sid) => catalogue.find((s) => s.id === sid && s.parent === parentService.id && s.active !== false));
  if (selectedSubs.some((s) => !s)) return NextResponse.json({ error: "One or more selected add-on services are invalid" }, { status: 422 });
  const selectedRows = [parentService, ...selectedSubs.filter(Boolean) as Service[]];
  const amount = selectedRows.reduce((sum, s) => sum + Math.max(0, Number(s.price) || 0), 0);
  const durationMinutes = selectedRows.reduce((sum, s) => sum + Math.max(0, Number((s as Service & { durationMinutes?: number }).durationMinutes) || (() => {
    const matches = String(s.duration ?? "").match(/\d+/g) ?? [];
    return matches.length ? Math.round(matches.map(Number).reduce((a,b)=>a+b,0) / matches.length) : 0;
  })()), 0);
  const serviceItems = selectedRows.map((s) => ({
    id: s.id, name: s.name, price: Number(s.price) || 0,
    durationMinutes: Math.max(0, Number((s as Service & { durationMinutes?: number }).durationMinutes) || (() => {
      const matches = String(s.duration ?? "").match(/\d+/g) ?? [];
      return matches.length ? Math.round(matches.map(Number).reduce((a,b)=>a+b,0) / matches.length) : 0;
    })()),
  }));
  const combinedServiceName = selectedRows.map((s) => s.name).join(" + ");

  // The customer never picks a Pro and never supplies the notify list. The
  // server builds a 5 km service-provider queue and progressively notifies
  // each 1 km ring for up to five minutes. First accept wins.
  const origin = resolveOrigin(body);
  if (!origin) {
    return NextResponse.json(
      { error: "A location is required to find nearby professionals" },
      { status: 422 },
    );
  }
  if (!isInsideJaipur(origin)) {
    return NextResponse.json(
      { error: "Kaamdaar is currently available in Jaipur only. Please choose a Jaipur service address." },
      { status: 422 },
    );
  }
  // Polygon boundaries are enabled only after Operations uploads approved zones.
  // Keep the legacy Jaipur coverage guard until that explicit cutover.
  if (serviceAreaPolygonEnforcementEnabled() &&
      !await isInsideConfiguredServiceArea(origin, body.serviceId)) {
    return NextResponse.json(
      { error: "This location is outside the active service area for the selected service." },
      { status: 422 },
    );
  }

  if (body.mode === "scheduled") {
    const date = String(body.date ?? "");
    const slot = String(body.slot ?? "");
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || !slot || slot === "ASAP") {
      return NextResponse.json({ error: "A valid date and scheduled time slot are required" }, { status: 422 });
    }
    const slotMatch = slot.match(/(\\d{1,2})(?::(\\d{2}))?\\s*(AM|PM)?/i);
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
      ...body,
      id: undefined,
      userId,
      providerId: "",
      providerName: "",
      providerProfile: undefined,
      providerPoint: undefined,
      phone: (user as { phone?: string }).phone ?? body.phone ?? "",
      serviceName: combinedServiceName,
      selectedSubServiceIds: requestedIds,
      serviceItems,
      durationMinutes,
      duration: durationMinutes ? `${durationMinutes} min` : body.duration,
      amount: Math.round(amount),
      pricingSnapshot: { ruleVersion: "catalogue-base-v1", baseAmount: Math.round(amount), appliedAdjustments: [], finalPrice: Math.round(amount), createdAt: Date.now() },
      paymentStatus: "unpaid",
      commission: Math.round((amount * rate) / 100),
      mode: "scheduled",
      status: "scheduled",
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
      originPoint: origin,
      originH3Cell: h3CellForPoint(origin),
      originH3Resolution: PROVIDER_H3_RESOLUTION,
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
    return NextResponse.json({ booking, scheduled: true, providerAssignmentAt: scheduledAt - 5 * 60 * 60_000 });
  }

  // H3 K=1 is queried first; the indexed search expands to K=2 when fewer
  // than three service-matching providers are found. Exact 5 km filtering follows.
  const candidates = await findNearbyProvidersInRings(origin, body.serviceId, (provider) =>
    isInsideJaipur(provider) &&
    provider.verified === true &&
    provider.availabilityStatus === "available" &&
    !provider.activeBookingId &&
    Boolean(provider.locationUpdatedAt && Date.now() - provider.locationUpdatedAt <= 2 * 60_000)
  );
  const eligibleCandidates = candidates.filter((match) =>
    isInsideJaipur(match.provider) && match.provider.verified === true
  );
  if (eligibleCandidates.length === 0) {
    return NextResponse.json(
      { error: "No Provider for this Service is Available Right Now, Try After Some Time" },
      { status: 409 },
    );
  }
  const routeEtas = await getOsrmTableEtasMinutes(
    origin,
    eligibleCandidates.map((match) => ({ lat: match.provider.lat, lng: match.provider.lng })),
  );
  const scoredCandidates = eligibleCandidates.map((match, index) => {
    const roadEtaMinutes = routeEtas?.[index] ?? etaMinutes(match.distanceKm);
    const locationFresh = Number.isFinite(match.provider.locationUpdatedAt) &&
      Date.now() - Number(match.provider.locationUpdatedAt) <= 2 * 60_000;
    return {
      ...match,
      etaMinutes: roadEtaMinutes,
      score: dispatchCandidateScore({
        etaMinutes: roadEtaMinutes,
        distanceKm: match.distanceKm,
        rating: match.provider.rating ?? 0,
        reviewCount: match.provider.reviewCount ?? match.provider.jobs ?? 0,
        locationFresh,
      }),
    };
  }).sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
  const rate = await commissionRate();
  const now = Date.now();
  const dispatchDeadlineAt = now + 5 * 60_000;

  // Keep the booking alive for the full five-minute search window even when
  // no Pro is available at creation time; the dispatcher rechecks availability.
  const booking = await insert("bookings", {
    ...body,
    id: undefined, // never trust a client id
    userId,
    // nobody is assigned at creation — a Pro must accept the offer first
    providerId: "",
    providerName: "",
    providerProfile: undefined,
    providerPoint: undefined,
    phone: (user as { phone?: string }).phone ?? body.phone ?? "",
    serviceName: combinedServiceName,
    selectedSubServiceIds: requestedIds,
    serviceItems,
    durationMinutes,
    duration: durationMinutes ? `${durationMinutes} min` : body.duration,
    amount: Math.round(amount),
    pricingSnapshot: { ruleVersion: "catalogue-base-v1", baseAmount: Math.round(amount), appliedAdjustments: [], finalPrice: Math.round(amount), createdAt: Date.now() },
    paymentStatus: "unpaid",
    commission: Math.round((amount * rate) / 100),
    status: "dispatched",
    createdAt: now,
    // Dispatcher opens the 1 km ring immediately, then advances on 40-second expiry.
    offerExpiresAt: now,
    notifiedIds: [],
    dispatchRingIds: [],
    dispatchQueueIds: scoredCandidates.map((match) => match.provider.id),
    dispatchRanking: scoredCandidates.map((match) => ({ providerId: match.provider.id, score: match.score, etaMinutes: match.etaMinutes, distanceKm: Number(match.distanceKm.toFixed(3)) })),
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
    originPoint: origin,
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
  await advanceProviderDispatch(booking.id);
  const currentBooking = await all<Booking>("bookings").then((rows) => rows.find((row) => row.id === booking.id) ?? booking);

  // Persist real catalogue demand so homepage ranking learns from actual bookings.
  const bookedService = await all<{ id: string; bookingCount?: number }>("services");
  const serviceRow = bookedService.find((service) => service.id === body.serviceId);
  if (serviceRow) {
    await patch("services", serviceRow.id, { bookingCount: Number(serviceRow.bookingCount ?? 0) + 1, lastBookedAt: now });
  }

  return NextResponse.json({
    booking: currentBooking,
    dispatch: {
      notified: Array.isArray(currentBooking.notifiedIds) ? currentBooking.notifiedIds.length : 0,
      notifiedTotal: currentBooking.dispatchNotifiedTotal ?? 0,
      queued: scoredCandidates.length,
      dispatchWindowSeconds: 40,
      searchWindowSeconds: 300,
      radiusKm: currentBooking.dispatchRingKm ?? 1,
      ring: currentBooking.dispatchRingKm ?? 1,
    },
  });
}
