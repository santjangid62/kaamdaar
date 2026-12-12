import { NextResponse } from "next/server";
import { find, patch, ready } from "../../../../server/db";
import type { User } from "../../../../lib/types";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../server/firebase-auth";

export async function POST(req: Request) {
  await ready();
  let body: { token?: string; platform?: string };
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const token = (body.token ?? "").trim();
  if (token.length < 40 || token.length > 4096) {
    return NextResponse.json({ error: "Valid FCM token is required" }, { status: 422 });
  }
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity?.phone || identity.role !== "customer") {
    return NextResponse.json({ error: "A valid customer session is required" }, { status: 401 });
  }
  const rows = await find<User & { id: string; phone?: string; fcmTokens?: string[] }>("users",
    (u: User & { phone?: string }) => normalizeIndianPhone(u.phone ?? "") === identity.phone);
  const user = rows[0];
  if (!user) return NextResponse.json({ error: "Customer account not found" }, { status: 404 });
  const tokens = (user.fcmTokens ?? []).filter((v: string) => v !== token);
  tokens.push(token);
  await patch("users", user.id, { fcmTokens: tokens.slice(-5), fcmPlatform: "web" });
  return NextResponse.json({ ok: true });
}