import { NextResponse } from "next/server";
import { find, ready, upsert } from "../../../../../server/db";
import { normalizeIndianPhone } from "../../../../../server/firebase-auth";
import { checkRateLimit, clientIp } from "../../../../../server/security";

export async function POST(req: Request) {
  // Never expose an admin OTP in an API response in production. Admins sign in
  // with email and password there.
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Phone OTP login is disabled in production. Use email and password." }, { status: 403 });
  }
  await ready();
  const ip = clientIp(req);
  const limit = checkRateLimit(`admin-otp-send:${ip}`, 20, 10 * 60_000);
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
  if (!phone) {
    return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
  }
  const admins = await find<{ id: string; phone?: string; status?: string }>(
    "adminUsers",
    (r) => normalizeIndianPhone(r.phone ?? "") === phone,
  );
  const admin = admins[0];
  if (!admin || String(admin.status ?? "Active").toLowerCase() !== "active") {
    return NextResponse.json({ error: "No active admin account for this number" }, { status: 404 });
  }
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  await upsert("loginOtps" as never, `admin:${phone}`, {
    phone,
    role: "admin",
    otp,
    createdAt: Date.now(),
    expiresAt: Date.now() + 5 * 60 * 1000,
  } as Record<string, unknown>);
  return NextResponse.json({ otp, expiresInSec: 300 });
}
