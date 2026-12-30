/** POST /api/coupons/validate — server-side coupon check and discount calculation. */
import { NextResponse } from "next/server";
import { validateCouponCode } from "../../../../server/coupons";
import { getServices } from "../../../../server/catalog";
import { gstConfig } from "../../../../server/settings";
import { calculateBill } from "../../../../lib/billing";
import { checkRateLimit, clientIp } from "../../../../server/security";

export async function POST(req: Request) {
  const limit = checkRateLimit(`coupon-validate:${clientIp(req)}`, 60, 10 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many coupon checks. Please try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const code = String(body.code ?? "").trim();
  const amount = Math.max(0, Number(body.amount ?? 0));
  const ids = Array.isArray(body.serviceIds)
    ? body.serviceIds.map((s) => String(s ?? "").trim()).filter(Boolean)
    : String(body.serviceId ?? "").trim() ? [String(body.serviceId).trim()] : [];
  const categoryIds: string[] = [];
  const categoryNames: string[] = [];
  if (String(body.categoryId ?? "").trim()) categoryIds.push(String(body.categoryId).trim());
  if (String(body.category ?? "").trim()) categoryNames.push(String(body.category).trim());
  if (ids.length) {
    const catalogue = await getServices(true);
    for (const id of ids) {
      const service = catalogue.find((s) => s.id === id);
      if (service) {
        if (service.category) categoryNames.push(service.category);
        if (service.categoryId) categoryIds.push(service.categoryId);
      }
    }
  }
  if (!code) return NextResponse.json({ ok: false, error: "Enter a coupon code" }, { status: 422 });
  const result = await validateCouponCode(code, {
    amount: Number.isFinite(amount) ? amount : 0, serviceIds: ids, categoryIds, categoryNames,
  });
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.reason ?? "Coupon is not valid" }, { status: 422 });
  }
  const bill = calculateBill(Number.isFinite(amount) ? amount : 0, result.discount, await gstConfig());
  return NextResponse.json({
    ok: true,
    bill,
    coupon: {
      code: result.coupon?.code ?? code,
      name: result.coupon?.name ?? code,
      type: result.coupon?.type ?? "percent",
      value: result.coupon?.value ?? 0,
    },
    discount: result.discount,
  });
}
