import { NextResponse } from "next/server";
import { all, ready } from "../../../../server/db";
import { isAuthed } from "../../../../lib/admin/auth";
import { bookingInvoiceNumber } from "../../../../server/invoice-pdf";
import { gstSettings } from "../../../../server/settings";
import type { Booking } from "../../../../lib/types";

const csv = (value: unknown) => {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export async function GET(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  await ready();
  const url = new URL(req.url);
  const now = new Date();
  const year = Number(url.searchParams.get("year") ?? now.getFullYear());
  const month = Number(url.searchParams.get("month") ?? now.getMonth() + 1);
  if (!Number.isInteger(year) || year < 2020 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    return NextResponse.json({ error: "Valid year and month are required" }, { status: 400 });
  }
  const settings = await gstSettings();
  const from = new Date(year, month - 1, 1).getTime();
  const until = new Date(year, month, 1).getTime();
  const bookings = await all<Booking>("bookings");
  const rows = bookings.filter(b =>
    b.status === "completed" && b.paymentStatus === "verified" &&
    typeof b.paidAt === "number" && b.paidAt >= from && b.paidAt < until
  ).sort((a, b) => (a.paidAt ?? 0) - (b.paidAt ?? 0));
  const rate = settings.gstEnabled ? Number(settings.gstRate) || 0 : 0;
  const header = [
    "Invoice No", "Invoice Date", "Seller Legal Name", "GSTIN", "SAC Code",
    "Booking ID", "Customer ID", "Service", "Taxable Value INR", "GST Rate",
    "GST Amount INR", "Invoice Total INR", "Payment Method",
  ];
  const lines = [header, ...rows.map(b => {
    const taxable = Math.max(0, Number(b.amount) || 0);
    const gst = Math.round(taxable * rate) / 100;
    return [
      bookingInvoiceNumber(b, settings), new Date(b.paidAt!).toISOString().slice(0, 10),
      settings.legalName || settings.tradeName, settings.gstin, settings.sacCode,
      b.id, b.userId, b.serviceName, taxable.toFixed(2), `${rate}%`,
      gst.toFixed(2), (taxable + gst).toFixed(2), b.paymentMethod ?? "",
    ];
  })].map(row => row.map(csv).join(",")).join("\r\n");
  const filename = `Kaamdaar-GST-Report-${year}-${String(month).padStart(2, "0")}.csv`;
  return new NextResponse(lines, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
