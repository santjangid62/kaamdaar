/**
 * GET /api/bookings/:id/payment-qr — PNG QR for the exact payable amount on
 * the assigned Pro's UPI ID. Scanning it opens any UPI app with the amount
 * pre-filled. Falls back to 404 when the Pro has no UPI ID (the uploaded QR is
 * still shown by the client).
 */
import { NextResponse } from "next/server";
import { get, ready } from "../../../../../server/db";
import { qrPng, upiPaymentUri } from "../../../../../lib/qr";
import { bookingBill } from "../../../../../lib/billing";
import type { Booking, Provider } from "../../../../../lib/types";

export const instant = false;

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const booking = await get<Booking>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  const provider = booking.providerId ? await get<Provider>("providers", booking.providerId) : null;
  const upiId = String(booking.providerProfile?.upiId ?? provider?.upiId ?? "").trim();
  if (!upiId) return NextResponse.json({ error: "Provider UPI ID is not configured" }, { status: 404 });
  const bill = bookingBill(booking);
  const amount = Math.round(Number(bill.grandTotal || 0) * 100) / 100;
  if (!(amount > 0)) return NextResponse.json({ error: "Payable amount is not available" }, { status: 409 });
  const name = String(booking.providerProfile?.name ?? booking.providerName ?? provider?.name ?? "Kaamdaar Provider");
  const uri = upiPaymentUri({ upiId, name, amount, note: `Kaamdaar ${booking.id}` });
  const png = qrPng(uri, 9, 4);
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(png.length),
      "Cache-Control": "no-store",
    },
  });
}
