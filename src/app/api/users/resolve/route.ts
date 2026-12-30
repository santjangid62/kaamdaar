/**
 * POST /api/users/resolve — after the phone-OTP verification succeeds, the
 * client sends the verified number; existing users come back unchanged,
 * first-timers get their account row created here (backend registration).
 */
import { NextResponse } from "next/server";
import { get, insert, listWhere, ready } from "../../../../server/db";
import type { User } from "../../../../lib/types";
import { createUserRegisteredNotification } from "../../../../server/notifications";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../server/firebase-auth";
import { migrateLegacyBlockedIfNeeded, refreshAccountStatus, type CustomerAccount } from "../../../../server/suspension";
import { safeUser } from "../../../../server/public-data";
import { applyReferralForNewUser } from "../../../../server/referrals";

function referralCode(phone: string): string {
  return `KDM${phone.replace(/\D/g, "").slice(-4)}`;
}

async function findCustomer(accountId: string | undefined, phone: string): Promise<(User & { id: string; status?: string }) | null> {
  if (accountId) {
    const direct = await get<User & { id: string; status?: string }>("users", accountId);
    if (direct && normalizeIndianPhone(direct.phone ?? "") === phone) return direct;
  }
  const rows = await listWhere<User & { id: string; status?: string }>(
    "users",
    { $or: [{ phone }, { phone: phone.slice(3) }] },
    (u) => normalizeIndianPhone(u.phone ?? "") === phone,
  );
  return rows[0] ?? null;
}

/** GET — fetch-only (used to refresh the session; never creates a row). */
export async function GET(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "A valid sign-in session is required" }, { status: 401 });
  if (identity.role !== "customer") {
    return NextResponse.json({ error: "Customer account required" }, { status: 403 });
  }
  const phone = normalizeIndianPhone(new URL(req.url).searchParams.get("phone") ?? identity.phone);
  if (phone !== identity.phone) {
    return NextResponse.json({ error: "You can only resolve your own account" }, { status: 403 });
  }
  if (!/^\+91[6-9]\d{9}$/.test(phone)) {
    return NextResponse.json({ user: null }, { status: 400 });
  }
  const user = await findCustomer(identity.accountId, phone);
  if (!user) return NextResponse.json({ user: null }, { status: 404 });
  if (user.status === "deleted") {
    return NextResponse.json({ user: null, error: "This account is unavailable" }, { status: 403 });
  }
  // Old-rule cancellation blocks move to a 15-day suspension first.
  const prepared = await migrateLegacyBlockedIfNeeded(user as unknown as CustomerAccount);
  if (prepared.status === "blocked") {
    return NextResponse.json({ user: null, error: "This account is unavailable" }, { status: 403 });
  }
  // Suspended accounts stay signed in so the customer can open the dashboard
  // and request reactivation; an expired suspension lifts here automatically.
  const account = await refreshAccountStatus(prepared);
  return NextResponse.json({ user: safeUser(account as User & Record<string, unknown>) });
}

export async function POST(req: Request) {
  await ready();
  let body: { phone?: string; platform?: "web" | "mobile_app"; referralCode?: string };
  try {
    body = (await req.json()) as { phone?: string; platform?: "web" | "mobile_app"; referralCode?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "A valid sign-in session is required" }, { status: 401 });
  if (identity.role !== "customer") {
    return NextResponse.json({ error: "Customer account required" }, { status: 403 });
  }
  const phone = (body.phone ?? "").trim();
  if (normalizeIndianPhone(phone) !== identity.phone) {
    return NextResponse.json({ error: "You can only register your verified account" }, { status: 403 });
  }
  if (!/^\+91[6-9]\d{9}$/.test(phone)) {
    return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
  }

  const existing = await findCustomer(identity.accountId, phone);
  if (existing) {
    if (existing.status === "deleted") {
      return NextResponse.json({ error: "This account has been deleted" }, { status: 403 });
    }
    const prepared = await migrateLegacyBlockedIfNeeded(existing as unknown as CustomerAccount);
    if (prepared.status === "blocked") {
      return NextResponse.json({ error: "This account is blocked. Contact support." }, { status: 403 });
    }
    const account = await refreshAccountStatus(prepared);
    return NextResponse.json({ user: safeUser(account as User & Record<string, unknown>), isNew: false });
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
  if (body.referralCode) {
    try {
      await applyReferralForNewUser(user, body.referralCode);
    } catch (error) {
      console.error("[referral] signup referral could not be applied", error);
    }
  }
  await createUserRegisteredNotification(user);
  return NextResponse.json({ user: safeUser(user), isNew: true });
}
