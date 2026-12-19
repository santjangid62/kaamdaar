/** Coupon + advertisement lookups shared by public APIs, checkout and admin. */
import { all, get, patch, ready } from "./db";
import type { Coupon, CouponAd } from "../lib/types";
import { checkCoupon, couponDiscountFor, type CouponContext } from "../lib/billing";

function normCode(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

export function couponCodeOf(coupon: Coupon): string {
  return normCode(coupon.code || coupon.id);
}

export async function listCoupons(): Promise<Coupon[]> {
  await ready();
  return all<Coupon>("coupons");
}

export async function findCouponByCode(code: string): Promise<Coupon | null> {
  const wanted = normCode(code);
  if (!wanted) return null;
  const rows = await listCoupons();
  return rows.find((c) => couponCodeOf(c) === wanted) ?? null;
}

/** Server-side validation used by both /api/coupons/validate and booking creation. */
export async function validateCouponCode(
  code: string,
  ctx: CouponContext,
  now = Date.now(),
): Promise<{ coupon: Coupon | null; discount: number; reason?: string; ok: boolean }> {
  const coupon = await findCouponByCode(code);
  if (!coupon) return { coupon: null, discount: 0, reason: "Coupon code is not valid", ok: false };
  const result = checkCoupon(coupon, ctx, now);
  if (!result.ok) return { coupon, discount: 0, reason: result.reason, ok: false };
  return { coupon, discount: result.discount, ok: true };
}

/** Active coupons that apply to this booking context, with the computed discount. */
export async function applicableCoupons(ctx: CouponContext, now = Date.now()): Promise<Array<Coupon & { discount: number }>> {
  const rows = await listCoupons();
  const out: Array<Coupon & { discount: number }> = [];
  for (const coupon of rows) {
    const result = checkCoupon(coupon, ctx, now);
    if (!result.ok) continue;
    out.push({ ...coupon, discount: couponDiscountFor(coupon, ctx.amount) });
  }
  return out.sort((a, b) => b.discount - a.discount);
}

/** Increment usage after a booking is created with the coupon. */
export async function incrementCouponUsage(coupon: Coupon): Promise<void> {
  await patch("coupons", coupon.id, { usedCount: Number(coupon.usedCount ?? 0) + 1 });
}

function dateMs(value: unknown, endOfDay: boolean): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value ?? "").trim();
  if (!text) return null;
  const raw = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? new Date(`${text}T${endOfDay ? "23:59:59" : "00:00:00"}+05:30`).getTime()
    : new Date(text).getTime();
  return Number.isFinite(raw) ? raw : null;
}

/** Ads active right now for a placement (or all placements when omitted). */
export async function activeAds(placement?: string, now = Date.now()): Promise<CouponAd[]> {
  await ready();
  const rows = await all<CouponAd>("couponAds");
  const wanted = String(placement ?? "").trim().toLowerCase();
  return rows
    .filter((ad) => ad.active !== false)
    .filter((ad) => !wanted || String(ad.placement ?? "").trim().toLowerCase() === wanted)
    .filter((ad) => {
      const from = dateMs(ad.startDate, false);
      const to = dateMs(ad.endDate, true);
      return (from === null || now >= from) && (to === null || now <= to);
    })
    .sort((a, b) => String(a.title ?? "").localeCompare(String(b.title ?? "")));
}

export async function getCouponByCodeOrId(value: string): Promise<Coupon | null> {
  const direct = await get<Coupon>("coupons", value);
  if (direct) return direct;
  return findCouponByCode(value);
}
