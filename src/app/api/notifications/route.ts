import { NextResponse } from "next/server";
import { get, listWhere, ready } from "../../../server/db";
import { firebaseIdentityFromRequest } from "../../../server/firebase-auth";
import type { User } from "../../../lib/types";

export async function GET(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (identity.role !== "customer" || !identity.accountId) {
    return NextResponse.json({ error: "Customer account not found" }, { status: 404 });
  }
  const customer = await get<User>("users", identity.accountId);
  if (!customer) return NextResponse.json({ error: "Customer account not found" }, { status: 404 });
  const phone = customer.phone || identity.phone;
  const rows = await listWhere<Record<string, unknown> & { userId?: string; phone?: string; createdAt?: number }>(
    "notifications",
    { $or: [{ userId: customer.id }, { phone }, { phone: phone.slice(3) }] },
    (row) => row.userId === customer.id || Boolean(row.phone && (row.phone === phone || row.phone === phone.slice(3))),
  );
  // Respect the customer's notification switch. Essential transactional and
  // security messages are still delivered; marketing/promotional rows are not.
  const essential = /^(booking|payment|order|security|account|otp|login|suspension|cancellation|refund|complaint|additional_work|scheduled|provider_|wallet|service)/i;
  const allowed = customer.notificationsEnabled === false
    ? rows.filter((row) => essential.test(String(row.type ?? "")))
    : rows;
  const notifications = allowed
    .sort((a, b) => Number(b.createdAt ?? 0) - Number(a.createdAt ?? 0))
    .slice(0, 100);
  return NextResponse.json({ notifications, unread: notifications.filter((row) => !row.readAt).length });
}
