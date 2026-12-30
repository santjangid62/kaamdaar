import { NextResponse } from "next/server";
import { ready, upsert } from "../../../../../server/db";
import { normalizeIndianPhone } from "../../../../../server/firebase-auth";
import { checkRateLimit, clientIp } from "../../../../../server/security";

export async function POST(req: Request) {
  // Never expose a super-admin OTP in an API response in production.
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Phone OTP login is disabled in production. Use email and password." }, { status: 403 });
  }
  await ready();
  const configuredPhone = normalizeIndianPhone(process.env.SUPER_ADMIN_PHONE ?? "");
  if (!configuredPhone) {
    return NextResponse.json({ error: "Super admin phone OTP is not configured" }, { status: 503 });
  }
  const ip = clientIp(req);
  const limit = checkRateLimit(`super-admin-otp-send:${ip}`, 20, 10 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  let body: { phone?: string };
  try { body = (await req.json()) as { phone?: string }; } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const phone = normalizeIndianPhone(body.phone ?? "");
  if (!phone || phone !== configuredPhone) {
    return NextResponse.json({ error: "No super admin account for this number" }, { status: 404 });
  }
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  await upsert("loginOtps" as never, `super_admin:${phone}`, {
    phone,
    role: "super_admin",
    otp,
    createdAt: Date.now(),
    expiresAt: Date.now() + 5 * 60 * 1000,
  } as Record<string, unknown>);
  return NextResponse.json({ otp, expiresInSec: 300 });
}
