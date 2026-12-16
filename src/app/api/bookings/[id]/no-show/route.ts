/** POST /api/bookings/:id/no-show — the assigned Pro reports the customer absent. */
import { NextResponse } from "next/server";
import { get, ready } from "../../../../../server/db";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import { reportCustomerAbsent } from "../../../../../server/no-show";
import type { Booking } from "../../../../../lib/types";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) {
    return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  }
  const booking = await get<Booking>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (identity.role !== "provider" || !identity.accountId || booking.providerId !== identity.accountId) {
    return NextResponse.json({ error: "Only the assigned provider can report this" }, { status: 403 });
  }
  const result = await reportCustomerAbsent(id, identity.accountId);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 409 });
  }
  return NextResponse.json({ ok: true, booking: await get<Booking>("bookings", id) });
}
