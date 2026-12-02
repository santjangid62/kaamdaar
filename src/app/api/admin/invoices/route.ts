import { NextResponse } from "next/server";
import { all, ready } from "../../../../server/db";
import { isAuthed } from "../../../../lib/admin/auth";
import { bookingInvoiceNumber } from "../../../../server/invoice-pdf";
import { gstSettings } from "../../../../server/settings";
import type { Booking, User } from "../../../../lib/types";

export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  await ready();
  const [bookings, users, settings] = await Promise.all([
    all<Booking>("bookings"), all<User>("users"), gstSettings(),
  ]);
  const rate = settings.gstEnabled ? Number(settings.gstRate) || 0 : 0;
  const rows = bookings.filter(b => b.status === "completed" && b.paymentStatus === "verified" && Boolean(b.paidAt))
    .sort((a,b) => (b.paidAt ?? 0) - (a.paidAt ?? 0))
    .map(b => {
      const taxable = Math.max(0, Number(b.amount) || 0);
      const gst = Math.round(taxable * rate) / 100;
      const user = users.find(u => u.id === b.userId);
      return {
        bookingId: b.id, invoiceNo: bookingInvoiceNumber(b, settings),
        customer: [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || user?.phone || b.userId,
        customerId: b.userId, service: b.serviceName,
        date: new Date(b.paidAt!).toISOString().slice(0,10),
        taxable, gstRate: rate, gst, total: Math.round((taxable + gst) * 100) / 100,
        paymentMethod: b.paymentMethod ?? "—",
      };
    });
  return NextResponse.json({ rows, gstRate: rate }, { headers: { "Cache-Control": "private, no-store" } });
}
