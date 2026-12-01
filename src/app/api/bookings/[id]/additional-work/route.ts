import { NextResponse } from "next/server";
import { all, get, insert, patch, ready, uid } from "../../../../../server/db";
import { commissionRate } from "../../../../../server/settings";
import { appendEvents, newEvent } from "../../../../../server/events";
import { generateOtp } from "../../../../../lib/dispatch";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../../server/firebase-auth";
import type { Booking, Provider, Service, User } from "../../../../../lib/types";

type ExtraWorkItem = {
  serviceId: string;
  name: string;
  description?: string;
  quantity: number;
  unitPrice: number;
  durationMinutes: number;
};

type ExtraWorkProposal = {
  id: string;
  providerId: string;
  providerName: string;
  items: ExtraWorkItem[];
  total: number;
  status: "pending" | "accepted" | "rejected" | "expired";
  createdAt: number;
  expiresAt: number;
  acceptedAt?: number;
  rejectedAt?: number;
};

function safeItems(input: unknown): ExtraWorkItem[] | null {
  if (!Array.isArray(input) || input.length < 1 || input.length > 15) return null;
  const rows: ExtraWorkItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return null;
    const row = raw as Record<string, unknown>;
    const serviceId = String(row.serviceId ?? "").trim();
    const name = String(row.name ?? "").trim().slice(0, 100);
    const description = String(row.description ?? "").trim().slice(0, 300);
    const quantity = Number(row.quantity ?? 1);
    const unitPrice = Number(row.unitPrice);
    const durationMinutes = Number(row.durationMinutes ?? 0);
    if (!serviceId || !name || !Number.isInteger(quantity) || quantity < 1 || quantity > 20 ||
        !Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 100000 ||
        !Number.isInteger(durationMinutes) || durationMinutes < 0 || durationMinutes > 1440) return null;
    rows.push({ serviceId, name, description, quantity, unitPrice: Math.round(unitPrice), durationMinutes });
  }
  const total = rows.reduce((sum, row) => sum + row.quantity * row.unitPrice, 0);
  return total > 0 && total <= 200000 ? rows : null;
}

/** Provider proposes additional work; customer approves it with the OTP shown in their app. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  const booking = await get<Booking & { additionalWorkProposal?: ExtraWorkProposal }>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (booking.status !== "in_progress") return NextResponse.json({ error: "Additional work can be proposed only while the service is in progress" }, { status: 409 });

  const providers = await all<Provider & { phone?: string }>("providers");
  const provider = providers.find((row) => row.id === booking.providerId &&
    normalizeIndianPhone(row.phone ?? "") === identity.phone);
  if (!provider) return NextResponse.json({ error: "Only the assigned provider can propose additional work" }, { status: 403 });

  const body = await req.json().catch(() => null) as { items?: unknown } | null;
  const items = safeItems(body?.items);
  if (!items) return NextResponse.json({ error: "Add 1–15 valid work items with quantity and rate. Total must be between ₹1 and ₹2,00,000." }, { status: 422 });

  const offeredIds = new Set(provider.services ?? []);
  const catalogue = await all<Service & { active?: boolean; parent?: string }>("services");
  for (const item of items) {
    const service = catalogue.find((row) => row.id === item.serviceId && row.active !== false);
    if (!offeredIds.has(item.serviceId) || !service) {
      return NextResponse.json({ error: "Provider can add only work categories available in their approved service list" }, { status: 403 });
    }
  }
  const current = booking.additionalWorkProposal;
  if (current?.status === "pending" && current.expiresAt > Date.now()) {
    return NextResponse.json({ error: "A previous additional-work quote is awaiting customer verification" }, { status: 409 });
  }

  const now = Date.now();
  const proposal: ExtraWorkProposal = {
    id: `extra_${now.toString(36)}`,
    providerId: provider.id,
    providerName: provider.name,
    items,
    total: items.reduce((sum, row) => sum + row.quantity * row.unitPrice, 0),
    status: "pending",
    createdAt: now,
    expiresAt: now + 15 * 60_000,
  };
  const otp = generateOtp();
  const events = appendEvents(booking.events, [
    newEvent("provider", "additional_work_proposed", `Provider proposed additional work worth ₹${proposal.total}`),
  ]);
  await patch("bookings", id, { additionalWorkProposal: proposal, additionalWorkOtp: otp, events });
  await insert("notifications", {
    id: uid("ntf"),
    type: "additional_work_quote",
    title: "Provider requested approval for extra work",
    message: `${provider.name} has proposed additional work worth ₹${proposal.total} for your ${booking.serviceName} booking. Review the quote and share the approval OTP only if you agree.`,
    userId: booking.userId,
    userName: booking.phone || "Customer",
    phone: booking.phone || "",
    platform: "Additional work quote",
    bookingId: booking.id,
    readAt: null,
    createdAt: now,
  });
  return NextResponse.json({ proposal, message: "Quote sent to customer for OTP approval" }, { status: 201 });
}

/** Provider enters the OTP shared by the customer; the customer may reject the quote in their app. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  const booking = await get<Booking & {
    additionalWorkProposal?: ExtraWorkProposal;
    additionalWorkOtp?: string;
    workSegments?: Array<{ startedAt: number; endedAt?: number }>;
  }>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

  const users = await all<User>("users");
  const providers = await all<Provider & { phone?: string }>("providers");
  const customer = users.find((row) => normalizeIndianPhone(row.phone ?? "") === identity.phone && row.id === booking.userId);
  const provider = providers.find((row) => normalizeIndianPhone(row.phone ?? "") === identity.phone && row.id === booking.providerId);

  const body = await req.json().catch(() => null) as { action?: string; otp?: string } | null;
  const proposal = booking.additionalWorkProposal;
  if (!proposal || proposal.status !== "pending") return NextResponse.json({ error: "No additional-work quote is awaiting approval" }, { status: 409 });
  if (proposal.expiresAt <= Date.now()) {
    await patch("bookings", id, { additionalWorkProposal: { ...proposal, status: "expired" }, additionalWorkOtp: null });
    return NextResponse.json({ error: "This quote expired. Ask the provider to send it again." }, { status: 410 });
  }
  if (body?.action === "reject") {
    if (!customer) return NextResponse.json({ error: "Only the booking customer can reject this quote" }, { status: 403 });
    const events = appendEvents(booking.events, [newEvent("customer", "additional_work_rejected", "Customer rejected the additional-work quote")]);
    const updated = await patch("bookings", id, {
      additionalWorkProposal: { ...proposal, status: "rejected", rejectedAt: Date.now() },
      additionalWorkOtp: null,
      events,
    });
    return NextResponse.json({ booking: updated });
  }
  if (body?.action !== "accept" || !provider || provider.id !== proposal.providerId ||
      String(body.otp ?? "") !== booking.additionalWorkOtp) {
    return NextResponse.json({ error: "Assigned provider must enter the customer's valid approval OTP" }, { status: 403 });
  }
  if (booking.status !== "in_progress") return NextResponse.json({ error: "This service is no longer in progress" }, { status: 409 });

  const now = Date.now();
  const rate = await commissionRate();
  const addedTotal = proposal.total;
  const newAmount = Math.round(booking.amount + addedTotal);
  const priorItems = Array.isArray(booking.serviceItems) ? booking.serviceItems : [];
  const addedItems = proposal.items.map((row, index) => ({
    id: `additional_${proposal.id}_${index + 1}`,
    serviceId: row.serviceId,
    name: row.name,
    description: row.description ?? "",
    quantity: row.quantity,
    price: row.unitPrice * row.quantity,
    unitPrice: row.unitPrice,
    durationMinutes: row.durationMinutes,
    additional: true,
  }));
  const workSegments = [...(booking.workSegments ?? [])];
  const last = workSegments[workSegments.length - 1];
  if (last && !last.endedAt) workSegments[workSegments.length - 1] = { ...last, endedAt: now };
  workSegments.push({ startedAt: now });
  const events = appendEvents(booking.events, [
    newEvent("customer", "additional_work_accepted", `Customer approved additional work worth ₹${addedTotal}; work timer restarted`),
  ]);
  const updated = await patch("bookings", id, {
    amount: newAmount,
    commission: Math.round((newAmount * rate) / 100),
    serviceName: [booking.serviceName, ...proposal.items.map((row) => row.name)].join(" + "),
    serviceItems: [...priorItems, ...addedItems],
    durationMinutes: Math.max(0, Number(booking.durationMinutes ?? 0)) +
      proposal.items.reduce((sum, row) => sum + row.durationMinutes * row.quantity, 0),
    startedAt: now,
    workSegments,
    additionalWorkProposal: { ...proposal, status: "accepted", acceptedAt: now },
    additionalWorkOtp: null,
    events,
  });
  return NextResponse.json({ booking: updated });
}
