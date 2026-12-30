import { NextResponse } from "next/server";
import { find, patch, ready } from "../../../../server/db";
import type { User } from "../../../../lib/types";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../server/firebase-auth";

type DevicePlatform = "android" | "ios" | "web";

/** Use the platform sent by the app; fall back to the request user agent. */
function devicePlatform(value: unknown, userAgent: string): DevicePlatform {
  const requested = String(value ?? "").trim().toLowerCase();
  if (requested === "android" || requested === "ios" || requested === "web") return requested;
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  return "web";
}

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
    (u: User & { phone?: string }) =>
      (identity.accountId ? u.id === identity.accountId : false) ||
      normalizeIndianPhone(u.phone ?? "") === identity.phone);
  const user = rows[0] ?? (identity.accountId ? await find<User & { id: string; phone?: string; fcmTokens?: string[] }>("users", (u) => u.id === identity.accountId).then((r) => r[0]) : undefined);
  if (!user) return NextResponse.json({ error: "Customer account not found" }, { status: 404 });
  const tokens = (user.fcmTokens ?? []).filter((v: string) => v !== token);
  tokens.push(token);
  const platform = devicePlatform(body.platform, req.headers.get("user-agent") ?? "");
  await patch("users", user.id, { fcmTokens: tokens.slice(-5), fcmPlatform: platform });
  return NextResponse.json({ ok: true });
}