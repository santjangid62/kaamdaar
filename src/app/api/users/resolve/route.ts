/**
 * POST /api/users/resolve — after the phone-OTP verification succeeds, the
 * client sends the verified number; existing users come back unchanged,
 * first-timers get their account row created here (backend registration).
 */
import { NextResponse } from "next/server";
import { find, insert, ready } from "../../../../server/db";
import type { User } from "../../../../lib/types";
import { createUserRegisteredNotification } from "../../../../server/notifications";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../server/firebase-auth";
import { migrateLegacyBlockedIfNeeded, refreshAccountStatus, type CustomerAccount } from "../../../../server/suspension";

function referralCode(phone: string): string {
  return `KDM${phone.replace(/\D/g, "").slice(-4)}`;
}

/** GET — fetch-only (used to refresh the session; never creates a row). */
export async function GET(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "A valid sign-in session is required" }, { status: 401 });
  const phone = new URL(req.url).searchParams.get("phone") ?? identity.phone;
  if (normalizeIndianPhone(phone) !== identity.phone) {
    return NextResponse.json({ error: "You can only resolve your own account" }, { status: 403 });
  }
  if (!/^\+91[6-9]\d{9}$/.test(phone)) {
    return NextResponse.json({ user: null }, { status: 400 });
  }
  const user = await find<User & { id: string; status?: string }>("users", (u) => u.phone === phone);
  if (!user[0]) return NextResponse.json({ user: null }, { status: 404 });
  if (user[0].status === "deleted") {
    return NextResponse.json({ user: null, error: "This account is unavailable" }, { status: 403 });
  }
  // Old-rule cancellation blocks move to a 15-day suspension first.
  const prepared = await migrateLegacyBlockedIfNeeded(user[0] as unknown as CustomerAccount);
  if (prepared.status === "blocked") {
    return NextResponse.json({ user: null, error: "This account is unavailable" }, { status: 403 });
  }
  // Suspended accounts stay signed in so the customer can open the dashboard
  // and request reactivation; an expired suspension lifts here automatically.
  const account = await refreshAccountStatus(prepared);
  return NextResponse.json({ user: account });
}

export async function POST(req: Request) {
  await ready();
  let body: { phone?: string; platform?: "web" | "mobile_app" };
  try {
    body = (await req.json()) as { phone?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "A valid sign-in session is required" }, { status: 401 });
  const phone = (body.phone ?? "").trim();
  if (normalizeIndianPhone(phone) !== identity.phone) {
    return NextResponse.json({ error: "You can only register your verified account" }, { status: 403 });
  }
  if (!/^\+91[6-9]\d{9}$/.test(phone)) {
    return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
  }

  const existing = await find<User & { id: string; status?: string }>("users", (u) => u.phone === phone);
  if (existing[0]) {
    if (existing[0].status === "deleted") {
      return NextResponse.json({ error: "This account has been deleted" }, { status: 403 });
    }
    const prepared = await migrateLegacyBlockedIfNeeded(existing[0] as unknown as CustomerAccount);
    if (prepared.status === "blocked") {
      return NextResponse.json({ error: "This account is blocked. Contact support." }, { status: 403 });
    }
    const account = await refreshAccountStatus(prepared);
    return NextResponse.json({ user: account, isNew: false });
  }

  const user = await insert<User & Record<string, unknown>>("users", {
    id: phone,
    phone,
    firstName: "",
    lastName: "",
    email: "",
    createdAt: Date.now(),
    referralCode: referralCode(phone),
    role: "customer",
    status: "active",
    registrationPlatform: body.platform === "mobile_app" ? "mobile_app" : "web",
  });
  await createUserRegisteredNotification(user);
  return NextResponse.json({ user, isNew: true });
}