import { NextResponse } from "next/server";
import { all, insert, patch, ready } from "../../../../server/db";
import { isAuthed, getAdminSession } from "../../../../lib/admin/auth";
import { hasPermission } from "../../../../lib/admin/permissions";
import type { Booking, GeoPoint, Provider, Service, TierPreference } from "../../../../lib/types";
import { matchProvidersInRings } from "../../../../lib/match";
import { amountForTier, priceForTier } from "../../../../lib/pricing";
import { commissionRate } from "../../../../server/settings";
import { advanceProviderDispatch } from "../../../../server/dispatch";
import { tryH3Cell } from "../../../../lib/h3";
import { newEvent } from "../../../../server/events";
import { haversineKm } from "../../../../lib/geo";
import { isPointServiceable, SERVICE_UNAVAILABLE_MESSAGE } from "../../../../server/service-areas";

const TEST_CUSTOMER_PHONE = "+919999999999";

export async function POST(req: Request) {
  await ready();
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "bookings")) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  let body: { serviceId?: string; lat?: number; lng?: number; tierPreference?: string };
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const serviceId = String(body.serviceId ?? "").trim();
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!serviceId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "serviceId, lat and lng are required" }, { status: 422 });
  }
  const origin: GeoPoint = { lat, lng };
  if (!(await isPointServiceable(origin))) {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_MESSAGE, code: "OUTSIDE_SERVICE_AREA" }, { status: 422 });
  }

  const catalogue = await all<Service & { parent?: string; active?: boolean; durationMinutes?: number }>("services");
  const service = catalogue.find((s) => s.id === serviceId && !s.parent && s.active !== false);
  if (!service) return NextResponse.json({ error: "Service not found" }, { status: 404 });

  // ensure test customer
  const users = await all<{ id: string; phone?: string; status?: string }>("users");
  let user = users.find((u) => u.phone === TEST_CUSTOMER_PHONE);
  if (!user) {
    const created = await insert("users", {
      id: TEST_CUSTOMER_PHONE,
      phone: TEST_CUSTOMER_PHONE,
      firstName: "Test",
      lastName: "Customer",
      email: "",
      role: "customer",
      status: "active",
      createdAt: Date.now(),
    } as Record<string, unknown>);
    user = created as { id: string; phone?: string; status?: string };
  }

  const tierPreference: TierPreference =
    body.tierPreference === "premium" || body.tierPreference === "regular" ? body.tierPreference : "both";
  const pricedTier = tierPreference === "premium" ? "premium" : "regular";
  const amount = amountForTier([service as Service], pricedTier);

  const providers = await all<Provider & { activeBookingId?: string; fcmTokens?: string[] }>("providers");
  const serviceableProviderIds = new Set<string>();
  await Promise.all(providers.map(async (p) => {
    if (p.verified === true && await isPointServiceable({ lat: p.lat, lng: p.lng })) serviceableProviderIds.add(p.id);
  }));
  const candidates = matchProvidersInRings(
    providers.filter((p) => serviceableProviderIds.has(p.id)),
    serviceId,
    origin,
    tierPreference,
  );
  if (candidates.length === 0) {
    return NextResponse.json({ error: "No eligible provider found for this service" }, { status: 409 });
  }

  // Test mode: mark candidate providers as live so the dispatch engine treats
  // them as reachable (their stored GPS is otherwise stale/missing).
  const nowStamp = Date.now();
  await Promise.all(candidates.map((m) => patch("providers", m.provider.id, { locationUpdatedAt: nowStamp })));

  const rate = await commissionRate();
  const now = Date.now();
  const booking = await insert("bookings", {
    userId: user.id,
    providerId: "",
    providerName: "",
    phone: TEST_CUSTOMER_PHONE,
    serviceId: service.id,
    serviceName: service.name,
    selectedSubServiceIds: [],
    serviceItems: [{ id: service.id, name: service.name, price: priceForTier(service as Service, pricedTier), durationMinutes: 0 }],
    durationMinutes: 0,
    duration: service.duration ?? "",
    amount: Math.round(amount),
    tierPreference,
    paymentStatus: "unpaid",
    commission: Math.round((amount * rate) / 100),
    mode: "instant",
    status: "dispatched",
    createdAt: now,
    offerExpiresAt: now,
    notifiedIds: [],
    dispatchRingIds: [],
    dispatchQueueIds: candidates.map((m) => m.provider.id),
    dispatchCursor: 0,
    dispatchStartedAt: now,
    dispatchDeadlineAt: now + 5 * 60_000,
    dispatchRingKm: 0,
    dispatchNotifiedTotal: 0,
    missedProviderIds: [],
    rejectedProviderIds: [],
    providerOfferHistory: [],
    dispatchRadiusKm: 0,
    dispatchedAt: now,
    originPoint: origin,
    originH3Cell: tryH3Cell(origin.lat, origin.lng),
    address: { label: "Test location", line1: "Test location", city: "Jaipur", pincode: "", lat: origin.lat, lng: origin.lng },
    date: new Date().toISOString().slice(0, 10),
    slot: "ASAP",
    events: [newEvent("customer", "created", "Admin booking test created")],
  } as unknown as Record<string, unknown>);

  await advanceProviderDispatch(booking.id);
  const current = (await all<Booking>("bookings")).find((b) => b.id === booking.id) ?? booking;
  return NextResponse.json({ booking: current, notified: await describeNotified(current as Booking), providers: await describeAllProviders(current as Booking, serviceId) });
}

async function describeNotified(booking: Booking) {
  const providers = await all<Provider & { lat?: number; lng?: number }>("providers");
  const origin = booking.originPoint as GeoPoint | undefined;
  return (booking.notifiedIds ?? []).map((id) => {
    const p = providers.find((x) => x.id === id);
    return {
      id,
      name: p?.name ?? id,
      distanceKm: origin && p ? Number(haversineKm(origin, p).toFixed(2)) : null,
      tier: (p as { tier?: string } | undefined)?.tier ?? "",
    };
  });
}

async function describeAllProviders(booking: Booking, serviceId: string) {
  const providers = await all<Provider & { lat?: number; lng?: number; phone?: string; status?: string; services?: string[]; tier?: string; verified?: boolean }>("providers");
  const catalogue = await all<{ id: string; name?: string }>("services");
  const nameById = new Map(catalogue.map((s) => [s.id, s.name ?? s.id]));
  const origin = booking.originPoint as GeoPoint | undefined;
  const notified = new Set(booking.notifiedIds ?? []);
  const missed = new Set(booking.missedProviderIds ?? []);
  const rejected = new Set(booking.rejectedProviderIds ?? []);
  const list = providers.map((p) => ({
    id: p.id,
    name: p.name,
    phone: p.phone ?? "",
    services: (p.services ?? []).map((id) => nameById.get(id) ?? id),
    offersService: (p.services ?? []).includes(serviceId),
    lat: p.lat ?? null,
    lng: p.lng ?? null,
    availability: p.status ?? "",
    tier: p.tier ?? "",
    verified: p.verified ?? false,
    distanceKm: origin && p.lat != null && p.lng != null ? Number(haversineKm(origin, p).toFixed(2)) : null,
    notified: notified.has(p.id),
    missed: missed.has(p.id),
    rejected: rejected.has(p.id),
  }));
  list.sort((a, b) => {
    if (a.distanceKm == null && b.distanceKm == null) return 0;
    if (a.distanceKm == null) return 1;
    if (b.distanceKm == null) return -1;
    return a.distanceKm - b.distanceKm;
  });
  return list;
}

export async function GET(req: Request) {
  await ready();
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "bookings")) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  await advanceProviderDispatch(id);
  const booking = (await all<Booking>("bookings")).find((b) => b.id === id) as Booking | undefined;
  if (!booking) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ booking, notified: await describeNotified(booking), providers: await describeAllProviders(booking, booking.serviceId ?? "") });
}