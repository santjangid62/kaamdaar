import { NextResponse } from "next/server";
import { all, get, ready } from "../../../../../server/db";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../../server/firebase-auth";
import { isAuthed } from "../../../../../lib/admin/auth";
import { bookingInvoiceNumber, createBookingInvoicePdf } from "../../../../../server/invoice-pdf";
import { gstSettings } from "../../../../../server/settings";
import type { Booking, Provider, User } from "../../../../../lib/types";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const booking = await get<Booking>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (booking.status !== "completed" || !booking.paidAt || booking.paymentStatus !== "verified") {
    return NextResponse.json({ error: "Invoice is available after Admin verifies payment" }, { status: 409 });
  }
  const admin = await isAuthed();
  let customerName = "Customer";
  if (!admin) {
    const identity = await firebaseIdentityFromRequest(req);
    if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
    const [users, providers] = await Promise.all([all<User>("users"), all<Provider & { phone?: string }>("providers")]);
    const user = users.find(row => row.id === booking.userId && normalizeIndianPhone(row.phone ?? "") === identity.phone);
    const provider = providers.find(row => row.id === booking.providerId && normalizeIndianPhone(row.phone ?? "") === identity.phone);
    if (!user && !provider) return NextResponse.json({ error: "Not authorized for this invoice" }, { status: 403 });
    if (user) customerName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "Customer";
  } else {
    const user = await get<User>("users", booking.userId);
    customerName = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || "Customer";
  }
  const settings = await gstSettings();
  const pdf = createBookingInvoicePdf(booking, customerName, settings);
  const invoiceNo = bookingInvoiceNumber(booking, settings);
  const body = Uint8Array.from(pdf).buffer;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoiceNo.replaceAll("/", "-")}.pdf"`,
      "X-Kaamdaar-Invoice-Number": invoiceNo,
      "Cache-Control": "private, no-store",
    },
  });
}
