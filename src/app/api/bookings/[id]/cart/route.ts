import { NextResponse } from "next/server";
import { get, patch, ready } from "../../../../../server/db";
import { getServices } from "../../../../../server/catalog";
import { commissionRate, gstConfig } from "../../../../../server/settings";
import { appendEvents, newEvent } from "../../../../../server/events";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import { calculateBill } from "../../../../../lib/billing";
import { validateCouponCode } from "../../../../../server/coupons";
import type { Booking, Provider, Service } from "../../../../../lib/types";

type CartLine = {
  id: string;
  serviceId?: string;
  name: string;
  price: number;
  unitPrice?: number;
  quantity?: number;
  durationMinutes: number;
  additional?: boolean;
};

function minutesFor(service: Service & { durationMinutes?: number }): number {
  const explicit = Number(service.durationMinutes ?? 0);
  if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit);
  const values = String(service.duration ?? "").match(/\d+/g)?.map(Number) ?? [];
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
}

/**
 * Add services offered by the assigned provider.
 * Before work starts they are added to the same booking cart.
 * While the service is in progress the bill (with GST/coupon) is recalculated
 * and the work timer restarts, matching the provider additional-work flow.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });

  const booking = await get<Booking & {
    providerServices?: string[];
    workSegments?: Array<{ startedAt: number; endedAt?: number }>;
  }>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

  if (identity.role !== "customer" || identity.accountId !== booking.userId) {
    return NextResponse.json({ error: "Only the booking customer can add services" }, { status: 403 });
  }

  const allowedStatuses = ["accepted", "scheduled", "enroute", "arrived", "in_progress"];
  if (!booking.providerId || !allowedStatuses.includes(booking.status)) {
    return NextResponse.json({ error: "Services can be added after a provider accepts the booking" }, { status: 409 });
  }
  const inProgress = booking.status === "in_progress";

  const provider = await get<Provider & { phone?: string }>("providers", booking.providerId);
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
  const catalogue = await getServices(true);
  const existingItems = Array.isArray(booking.serviceItems) ? booking.serviceItems : [];
  // A service already present in the booking (primary or added earlier) cannot be added twice.
  const existingIds = new Set<string>();
  for (const item of existingItems) {
    const row = item as { id?: string; serviceId?: string };
    if (row.id) existingIds.add(String(row.id));
    if (row.serviceId) existingIds.add(String(row.serviceId));
  }
  const additions: CartLine[] = [];

  for (const serviceId of requestedIds) {
    if (!allowedIds.has(serviceId)) {
      return NextResponse.json({ error: "This provider does not offer one or more selected services" }, { status: 403 });
    }
    if (existingIds.has(serviceId) || (booking.selectedSubServiceIds ?? []).includes(serviceId)) {
      return NextResponse.json({ error: "One or more selected services are already in this booking" }, { status: 409 });
    }
    const service = catalogue.find((row) => row.id === serviceId && row.active !== false);
    if (!service) return NextResponse.json({ error: "One or more selected services are no longer available" }, { status: 422 });
    const price = Math.max(0, Math.round(Number(service.price) || 0));
    const durationMinutes = minutesFor(service as Service & { durationMinutes?: number });
    additions.push({
      id: inProgress ? `additional_cart_${Date.now().toString(36)}_${additions.length + 1}_${service.id}` : service.id,
      serviceId: service.id,
      name: service.name,
      price,
      unitPrice: price,
      quantity: 1,
      durationMinutes,
      ...(inProgress ? { additional: true } : {}),
    });
  }

  const addedAmount = additions.reduce((sum, item) => sum + item.price, 0);
  if (addedAmount <= 0 || booking.amount + addedAmount > 200000) {
    return NextResponse.json({ error: "Cart total must be between ₹1 and ₹2,00,000" }, { status: 422 });
  }

  const now = Date.now();
  const rate = await commissionRate();
  const serviceItems = [...existingItems, ...additions];
  const durationMinutes = Math.max(0, Number(booking.durationMinutes ?? 0)) +
    additions.reduce((sum, item) => sum + item.durationMinutes, 0);

  // Recalculate the bill with coupon and GST so the invoice stays transparent.
  const priorSubtotal = Math.round(Number(booking.subtotal ?? booking.amount ?? 0));
  const newSubtotal = priorSubtotal + addedAmount;
  const serviceIdList = [booking.serviceId, ...(booking.selectedSubServiceIds ?? []), ...requestedIds];
  const categoryIds = serviceIdList
    .map((sid) => String((catalogue.find((s) => s.id === sid) as (Service & { categoryId?: string }) | undefined)?.categoryId ?? ""))
    .filter(Boolean);
  const categoryNames = serviceIdList
    .map((sid) => String(catalogue.find((s) => s.id === sid)?.category ?? ""))
    .filter(Boolean);
  let discount = 0;
  let coupon = null;
  if (booking.couponCode) {
    const result = await validateCouponCode(booking.couponCode, {
      amount: newSubtotal, serviceIds: serviceIdList, categoryIds, categoryNames,
    });
    if (result.ok) { discount = result.discount; coupon = result.coupon; }
  }
  const bill = calculateBill(newSubtotal, discount, await gstConfig());

  const changes: Record<string, unknown> = {
    providerServices: [...new Set(provider.services ?? [])],
    serviceItems,
    selectedSubServiceIds: [...new Set([...(booking.selectedSubServiceIds ?? []), ...requestedIds])],
    serviceName: serviceItems.map((item) => (item as { name?: string }).name ?? "Service").join(" + "),
    subtotal: bill.subtotal,
    discount: bill.discount,
    couponCode: coupon?.code ?? booking.couponCode,
    couponName: coupon?.name ?? booking.couponName,
    taxableAmount: bill.taxableAmount,
    cgst: bill.cgst,
    sgst: bill.sgst,
    totalGst: bill.totalGst,
    grandTotal: bill.grandTotal,
    amount: bill.grandTotal,
    commission: Math.round((bill.grandTotal * rate) / 100),
    durationMinutes,
    duration: durationMinutes ? `${durationMinutes} min` : booking.duration,
    cartUpdatedAt: now,
  };

  const events = [newEvent("customer", "services_added_to_cart",
    `Customer added ${additions.map((item) => item.name).join(", ")} to the booking (+₹${addedAmount})`)];
  if (inProgress) {
    const workSegments = [...(booking.workSegments ?? [])];
    const last = workSegments[workSegments.length - 1];
    if (last && !last.endedAt) workSegments[workSegments.length - 1] = { ...last, endedAt: now };
    workSegments.push({ startedAt: now });
    changes.startedAt = now;
    changes.workSegments = workSegments;
    events.push(newEvent("customer", "additional_work_accepted",
      `Customer added services during service worth ₹${addedAmount}; work timer restarted`));
  }
  changes.events = appendEvents(booking.events, events);

  const updated = await patch("bookings", id, changes);

  return NextResponse.json({
    booking: updated,
    added: additions,
    addedAmount,
    totalAmount: bill.grandTotal,
    message: inProgress
      ? "Services added during service. Bill recalculated and work timer restarted."
      : "Services added to the same provider booking",
  });
}
