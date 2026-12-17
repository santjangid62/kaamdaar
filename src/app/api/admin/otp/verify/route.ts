import { NextResponse } from "next/server";
import { all, find, ready, remove } from "../../../../../server/db";
import { normalizeIndianPhone } from "../../../../../server/firebase-auth";
import { checkRateLimit, clientIp, safeEqualText } from "../../../../../server/security";
import { ADMIN_COOKIE, createSessionToken, isAdminAuthConfigured } from "../../../../../lib/admin/auth";

export async function POST(req: Request) {
  if (!isAdminAuthConfigured()) {
    return NextResponse.json({ error: "Admin auth is not configured" }, { status: 503 });
  }
  await ready();
  const ip = clientIp(req);
  const limit = checkRateLimit(`admin-otp-verify:${ip}`, 20, 10 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  let body: { phone?: string; otp?: string };
  try { body = (await req.json()) as { phone?: string; otp?: string }; } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const phone = normalizeIndianPhone(body.phone ?? "");
  if (!phone) {
    return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
  }
  const otpId = `admin:${phone}`;
  const rows = await find<{ id: string; phone?: string; role?: string; otp?: string; expiresAt?: number }>(
    "loginOtps" as never,
    (r) => r.id === otpId || (normalizeIndianPhone(r.phone ?? "") === phone && r.role === "admin"),
  );
  const record = rows[0] ?? null;
  if (!record || !record.otp || !safeEqualText((body.otp ?? "").trim(), String(record.otp)) ||
      Number(record.expiresAt ?? 0) < Date.now()) {
    return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
  }
  await remove("loginOtps" as never, record.id);

  const admins = await find<{ id: string; phone?: string; email?: string; role?: string; status?: string; permissions?: unknown }>(
    "adminUsers",
    (r) => normalizeIndianPhone(r.phone ?? "") === phone,
  );
  const admin = admins[0];
  if (!admin || String(admin.status ?? "Active").toLowerCase() !== "active") {
    return NextResponse.json({ error: "No active admin account for this number" }, { status: 404 });
  }
  const permissions = Array.isArray(admin.permissions)
    ? admin.permissions.map(String)
    : String(admin.role ?? "") === "Super Admin"
      ? ["*"]
      : [];
  const res = NextResponse.json({ ok: true, email: admin.email ?? "", role: admin.role ?? "Operations" });
  res.cookies.set(ADMIN_COOKIE, createSessionToken({ uid: admin.id, email: admin.email ?? "", role: String(admin.role ?? "Operations"), permissions }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return res;
}
