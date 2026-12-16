import { NextResponse } from "next/server";
import { all, ready } from "../../../../server/db";
import { checkRateLimit, clientIp } from "../../../../server/security";

function digits(phone: string): string {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length > 10 ? d.slice(-10) : d;
}

export async function GET(req: Request) {
  const limit = checkRateLimit(`provider-exists:${clientIp(req)}`, 30, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { exists: false, error: "Too many requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  await ready();
  const phone = new URL(req.url).searchParams.get("phone") ?? "";
  const want = digits(phone);
  if (!/^[6-9]\d{9}$/.test(want)) {
    return NextResponse.json({ exists: false }, { status: 200 });
  }
  const rows = await all<{ phone?: string }>("providers");
  const exists = rows.some((p: { phone?: string }) => digits(p.phone ?? "") === want);
  return NextResponse.json({ exists });
}
