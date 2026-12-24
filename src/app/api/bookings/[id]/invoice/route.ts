import { NextResponse } from "next/server";
import { claimInvoiceNumber, get, nextSequence, ready } from "../../../../../server/db";
import { financialYear, invoiceNumberFor } from "../../../../../lib/billing";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import { isAuthed } from "../../../../../lib/admin/auth";
import { createBookingInvoicePdf } from "../../../../../server/invoice-pdf";
import type { Booking, User } from "../../../../../lib/types";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const booking = await get<Booking>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (booking.status !== "completed" || !booking.paidAt || booking.paymentStatus !== "verified") {
    return NextResponse.json({ error: "Invoice is available after the provider confirms payment received" }, { status: 409 });
  }

  const admin = await isAuthed();
  let customerName = "Customer";
  if (!admin) {
    const identity = await firebaseIdentityFromRequest(req);
    if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
    const isCustomer = identity.role === "customer" && identity.accountId === booking.userId;
    const isProvider = identity.role === "provider" && Boolean(booking.providerId) && identity.accountId === booking.providerId;
    if (!isCustomer && !isProvider) return NextResponse.json({ error: "Not authorized for this invoice" }, { status: 403 });
    if (isCustomer) {
      const user = await get<User>("users", booking.userId);
      customerName = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || "Customer";
    }
  } else {
    const user = await get<User>("users", booking.userId);
    customerName = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || "Customer";
  }

  // Allocate the sequential invoice number once, safely under concurrent requests.
  if (!booking.invoiceNumber) {
    const fy = financialYear(booking.paidAt ?? booking.completedAt ?? Date.now());
    const seq = await nextSequence(`invoice_${fy}`);
    const candidate = invoiceNumberFor(fy, seq);
    const claimed = await claimInvoiceNumber(booking.id, candidate);
    if (claimed) {
      booking.invoiceNumber = candidate;
    } else {
      const fresh = await get<Booking>("bookings", id);
      booking.invoiceNumber = fresh?.invoiceNumber ?? candidate;
    }
  }
  const pdf = createBookingInvoicePdf(booking, customerName);
  // Copy into a concrete ArrayBuffer so the Web Response BodyInit type is portable.
  const body = Uint8Array.from(pdf).buffer;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${(booking.invoiceNumber ?? `Kaamdaar-Invoice-${booking.id}`).replace(/[^A-Za-z0-9-]/g, "-")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
