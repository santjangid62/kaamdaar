import { NextResponse } from "next/server";
import { find, ready, remove } from "../../../../../server/db";
import { normalizeIndianPhone } from "../../../../../server/firebase-auth";
import { checkRateLimit, clientIp, safeEqualText } from "../../../../../server/security";
import { SUPER_ADMIN_COOKIE, createSuperAdminSession } from "../../../../../lib/super-admin/auth";

export async function POST(req: Request) {
  const configuredPhone = normalizeIndianPhone(process.env.SUPER_ADMIN_PHONE ?? "");
  const secret = process.env.SUPER_ADMIN_SESSION_SECRET ?? process.env.ADMIN_SESSION_SECRET ?? "";
  if (!configuredPhone || secret.length < 32) {
    return NextResponse.json({ error: "Super admin phone OTP is not configured" }, { status: 503 });
  }
  await ready();
  const ip = clientIp(req);
  const limit = checkRateLimit(`super-admin-otp-verify:${ip}`, 20, 10 * 60_000);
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
  if (!phone || phone !== configuredPhone) {
    return NextResponse.json({ error: "No super admin account for this number" }, { status: 404 });
  }
  const otpId = `super_admin:${phone}`;
  const rows = await find<{ id: string; phone?: string; role?: string; otp?: string; expiresAt?: number }>(
    "loginOtps" as never,
    (r) => r.id === otpId || (normalizeIndianPhone(r.phone ?? "") === phone && r.role === "super_admin"),
  );
  const record = rows[0] ?? null;
  if (!record || !record.otp || !safeEqualText((body.otp ?? "").trim(), String(record.otp)) ||
      Number(record.expiresAt ?? 0) < Date.now()) {
    return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
  }
  await remove("loginOtps" as never, record.id);
  const res = NextResponse.json({ ok: true, email: (process.env.SUPER_ADMIN_EMAIL ?? "").trim().toLowerCase(), role: "super_admin" });
  res.cookies.set(SUPER_ADMIN_COOKIE, createSuperAdminSession(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return res;
}
