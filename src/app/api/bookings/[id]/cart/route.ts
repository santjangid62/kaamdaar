import { NextResponse } from "next/server";
import { get, insert, patch, ready, uid } from "../../../../../server/db";
import { getServices } from "../../../../../server/catalog";
import { commissionRate, gstConfig } from "../../../../../server/settings";
import { appendEvents, newEvent } from "../../../../../server/events";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import { calculateBill, commissionOnBase } from "../../../../../lib/billing";
import { validateCouponCode } from "../../../../../server/coupons";
import { generateOtp } from "../../../../../lib/dispatch";
import type { Booking, Provider, Service } from "../../../../../lib/types";

type CartLine = {
  id: string;
  serviceId?: string;
  name: string;
  description?: string;
  price: number;
  unitPrice?: number;
  quantity?: number;
  durationMinutes: number;
  additional?: boolean;
};

type ExtraWorkProposal = {
  id: string;
  providerId: string;
  providerName: string;
  requestedBy: "provider" | "customer";
  items: Array<{
    serviceId: string;
    name: string;
    description?: string;
    quantity: number;
    unitPrice: number;
    durationMinutes: number;
  }>;
  total: number;
  status: "pending" | "accepted" | "rejected" | "expired";
  createdAt: number;
  expiresAt: number;
};

function minutesFor(service: Service & { durationMinutes?: number }): number {
  const explicit = Number(service.durationMinutes ?? 0);
  if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit);
  const values = String(service.duration ?? "").match(/\d+/g)?.map(Number) ?? [];
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
}

/**
 * Add services offered by the assigned provider.
 * Before work starts they are added to the same booking cart immediately.
 * While the service is in progress the customer's selection becomes an
 * additional-work quote: the provider must enter the customer's approval OTP
 * before the extra work, bill, GST and timer are applied.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });

  const booking = await get<Booking & {
    providerServices?: string[];
    workSegments?: Array<{ startedAt: number; endedAt?: number }>;
    additionalWorkProposal?: ExtraWorkProposal;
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

  if (inProgress) {
    const active = booking.additionalWorkProposal;
    if (active?.status === "pending" && active.expiresAt > Date.now()) {
      return NextResponse.json({ error: "A previous additional-work quote is awaiting OTP verification" }, { status: 409 });
    }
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
      description: String(service.description ?? "").slice(0, 300),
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

  if (inProgress) {
    // In-progress services need the customer's OTP verification by the
    // provider (same gate as provider-proposed additional work).
    const proposal: ExtraWorkProposal = {
      id: `extra_${now.toString(36)}`,
      providerId: provider.id,
      providerName: provider.name,
      requestedBy: "customer",
      items: additions.map((item) => ({
        serviceId: String(item.serviceId),
        name: item.name,
        description: item.description,
        quantity: 1,
        unitPrice: item.unitPrice ?? item.price,
        durationMinutes: item.durationMinutes,
      })),
      total: addedAmount,
      status: "pending",
      createdAt: now,
      expiresAt: now + 15 * 60_000,
    };
    const otp = generateOtp();
    const events = appendEvents(booking.events, [
      newEvent("customer", "additional_work_requested",
        `Customer requested ${additions.map((item) => item.name).join(", ")} during service (+₹${addedAmount}); awaiting OTP verification`),
    ]);
    const updated = await patch("bookings", id, {
      additionalWorkProposal: proposal,
      additionalWorkOtp: otp,
      events,
    });
    await insert("notifications", {
      id: uid("ntf"),
      type: "additional_work_request",
      title: "Customer added extra services",
      message: `${booking.phone || "Customer"} added ${additions.map((item) => item.name).join(", ")} worth ₹${addedAmount} to booking ${booking.id}. Take the approval OTP from the customer and verify it to start the extra work.`,
      userId: provider.id,
      userName: provider.name,
      phone: provider.phone ?? "",
      providerId: provider.id,
      bookingId: booking.id,
      platform: "Additional work quote",
      readAt: null,
      createdAt: now,
    });
    return NextResponse.json({
      booking: updated,
      added: additions,
      addedAmount,
      totalAmount: bill.grandTotal,
      proposal,
      message: "Extra services need OTP verification. Share the approval OTP with the provider to start the work.",
    });
  }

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
    commission: commissionOnBase(bill.taxableAmount, rate),
    durationMinutes,
    duration: durationMinutes ? `${durationMinutes} min` : booking.duration,
    cartUpdatedAt: now,
  };

  const events = [newEvent("customer", "services_added_to_cart",
    `Customer added ${additions.map((item) => item.name).join(", ")} to the booking (+₹${addedAmount})`)];
  changes.events = appendEvents(booking.events, events);

  const updated = await patch("bookings", id, changes);

  return NextResponse.json({
    booking: updated,
    added: additions,
    addedAmount,
    totalAmount: bill.grandTotal,
    message: "Services added to the same provider booking",
  });
}
