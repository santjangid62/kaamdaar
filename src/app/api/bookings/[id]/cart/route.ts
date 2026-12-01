import { NextResponse } from "next/server";
import { all, get, patch, ready } from "../../../../../server/db";
import { commissionRate } from "../../../../../server/settings";
import { appendEvents, newEvent } from "../../../../../server/events";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../../server/firebase-auth";
import type { Booking, Provider, Service, User } from "../../../../../lib/types";

type CartLine = { id: string; name: string; price: number; durationMinutes: number };

function minutesFor(service: Service & { durationMinutes?: number }): number {
  const explicit = Number(service.durationMinutes ?? 0);
  if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit);
  const values = String(service.duration ?? "").match(/\d+/g)?.map(Number) ?? [];
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
}

/** Add only services covered by the provider who already accepted this booking. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });

  const booking = await get<Booking & { providerServices?: string[] }>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

  const users = await all<User>("users");
  const customer = users.find((row) => row.id === booking.userId &&
    normalizeIndianPhone(row.phone ?? "") === identity.phone);
  if (!customer) return NextResponse.json({ error: "Only the booking customer can add services" }, { status: 403 });

  if (!booking.providerId || !["accepted", "scheduled", "enroute", "arrived"].includes(booking.status)) {
    return NextResponse.json({ error: "Services can be added after a provider accepts and before work starts" }, { status: 409 });
  }

  const providers = await all<Provider & { phone?: string }>("providers");
  const provider = providers.find((row) => row.id === booking.providerId);
  if (!provider || provider.verified !== true) {
    return NextResponse.json({ error: "Assigned provider is not available for cart updates" }, { status: 409 });
  }

  const body = await req.json().catch(() => null) as { serviceIds?: unknown } | null;
  if (!Array.isArray(body?.serviceIds) || body.serviceIds.length < 1 || body.serviceIds.length > 12) {
    return NextResponse.json({ error: "Select between 1 and 12 services" }, { status: 422 });
  }
  const requestedIds = [...new Set(body.serviceIds.map((value) => String(value).trim()).filter(Boolean))];
  if (requestedIds.length !== body.serviceIds.length) {
    return NextResponse.json({ error: "Invalid or duplicate service selection" }, { status: 422 });
  }

  const allowedIds = new Set(provider.services ?? []);
  const catalogue = await all<Service & { active?: boolean; durationMinutes?: number }>("services");
  const existingItems = Array.isArray(booking.serviceItems) ? booking.serviceItems : [];
  const existingIds = new Set(existingItems.map((item) => item.id));
  const additions: CartLine[] = [];

  for (const serviceId of requestedIds) {
    if (!allowedIds.has(serviceId)) {
      return NextResponse.json({ error: "This provider does not offer one or more selected services" }, { status: 403 });
    }
    if (existingIds.has(serviceId)) {
      return NextResponse.json({ error: "One or more selected services are already in this booking" }, { status: 409 });
    }
    const service = catalogue.find((row) => row.id === serviceId && row.active !== false);
    if (!service) return NextResponse.json({ error: "One or more selected services are no longer available" }, { status: 422 });
    additions.push({
      id: service.id,
      name: service.name,
      price: Math.max(0, Math.round(Number(service.price) || 0)),
      durationMinutes: minutesFor(service),
    });
  }

  const addedAmount = additions.reduce((sum, item) => sum + item.price, 0);
  if (addedAmount <= 0 || booking.amount + addedAmount > 200000) {
    return NextResponse.json({ error: "Cart total must be between ₹1 and ₹2,00,000" }, { status: 422 });
  }

  const now = Date.now();
  const amount = Math.round(booking.amount + addedAmount);
  const rate = await commissionRate();
  const serviceItems = [...existingItems, ...additions];
  const durationMinutes = Math.max(0, Number(booking.durationMinutes ?? 0)) +
    additions.reduce((sum, item) => sum + item.durationMinutes, 0);
  const events = appendEvents(booking.events, [
    newEvent("customer", "services_added_to_cart",
      `Customer added ${additions.map((item) => item.name).join(", ")} to the booking (+₹${addedAmount})`),
  ]);

  const updated = await patch("bookings", id, {
    providerServices: [...new Set(provider.services ?? [])],
    serviceItems,
    selectedSubServiceIds: [...new Set([...(booking.selectedSubServiceIds ?? []), ...requestedIds])],
    serviceName: serviceItems.map((item) => item.name).join(" + "),
    amount,
    commission: Math.round((amount * rate) / 100),
    durationMinutes,
    duration: durationMinutes ? `${durationMinutes} min` : booking.duration,
    cartUpdatedAt: now,
    events,
  });

  return NextResponse.json({
    booking: updated,
    added: additions,
    addedAmount,
    totalAmount: amount,
    message: "Services added to the same provider booking",
  });
}
