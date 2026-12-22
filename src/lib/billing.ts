/** GST, coupon discounts and invoice numbering shared by web, apps and admin. */
import type { Coupon } from "./types";

export interface GstConfig {
  enabled: boolean;
  gstRate: number;
  cgstRate: number;
  sgstRate: number;
}

export const DEFAULT_GST: GstConfig = {
  enabled: true,
  gstRate: 5,
  cgstRate: 2.5,
  sgstRate: 2.5,
};

export interface BillBreakdown {
  subtotal: number;
  discount: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  totalGst: number;
  grandTotal: number;
  gstRate: number;
  cgstRate: number;
  sgstRate: number;
  gstEnabled: boolean;
}

const money = (n: number): number => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

/** Taxable amount plus CGST/SGST split and grand total. */
export function calculateBill(
  subtotal: number,
  discount: number,
  config: GstConfig = DEFAULT_GST,
): BillBreakdown {
  const base = Math.max(0, money(subtotal));
  const off = Math.max(0, Math.min(base, money(discount)));
  const taxableAmount = money(base - off);
  if (!config.enabled || taxableAmount <= 0) {
    return {
      subtotal: base,
      discount: off,
      taxableAmount,
      cgst: 0,
      sgst: 0,
      totalGst: 0,
      grandTotal: taxableAmount,
      gstRate: config.gstRate,
      cgstRate: config.cgstRate,
      sgstRate: config.sgstRate,
      gstEnabled: config.enabled,
    };
  }
  const cgst = money((taxableAmount * config.cgstRate) / 100);
  const sgst = money((taxableAmount * config.sgstRate) / 100);
  const totalGst = money(cgst + sgst);
  return {
    subtotal: base,
    discount: off,
    taxableAmount,
    cgst,
    sgst,
    totalGst,
    grandTotal: money(taxableAmount + totalGst),
    gstRate: config.gstRate,
    cgstRate: config.cgstRate,
    sgstRate: config.sgstRate,
    gstEnabled: config.enabled,
  };
}

/* ── coupons ─────────────────────────────────────────────────────── */

function listOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v ?? "").trim()).filter(Boolean);
  if (typeof value === "string") {
    return value
      .split(/[,\n]/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function dateStart(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value ?? "").trim();
  if (!text) return null;
  const raw = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? new Date(`${text}T00:00:00+05:30`).getTime()
    : new Date(text).getTime();
  return Number.isFinite(raw) ? raw : null;
}

function dateEnd(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value ?? "").trim();
  if (!text) return null;
  const raw = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? new Date(`${text}T23:59:59+05:30`).getTime()
    : new Date(text).getTime();
  return Number.isFinite(raw) ? raw : null;
}

export interface CouponContext {
  amount: number;
  serviceIds: string[];
  categoryIds: string[];
  categoryNames?: string[];
}

export interface CouponCheck {
  ok: boolean;
  discount: number;
  reason?: string;
}

/** Discount value only (no eligibility checks) for a coupon and order amount. */
export function couponDiscountFor(coupon: Coupon, amount: number): number {
  const base = Math.max(0, money(amount));
  if (base <= 0) return 0;
  const value = Number(coupon.value ?? 0);
  let discount = coupon.type === "fixed" ? value : (base * value) / 100;
  const cap = Number(coupon.maxDiscount ?? 0);
  if (cap > 0) discount = Math.min(discount, cap);
  return money(Math.max(0, Math.min(base, discount)));
}

/** Full server-side coupon validation: active, dates, usage, minimum and scope. */
export function checkCoupon(coupon: Coupon | null | undefined, ctx: CouponContext, now = Date.now()): CouponCheck {
  if (!coupon) return { ok: false, discount: 0, reason: "Coupon code is not valid" };
  if (coupon.active === false) return { ok: false, discount: 0, reason: "This coupon is not active" };
  const from = dateStart(coupon.validFrom);
  const to = dateEnd(coupon.validTo);
  if (from !== null && now < from) return { ok: false, discount: 0, reason: "This coupon is not yet valid" };
  if (to !== null && now > to) return { ok: false, discount: 0, reason: "This coupon has expired" };
  const usageLimit = Number(coupon.usageLimit ?? 0);
  if (usageLimit > 0 && Number(coupon.usedCount ?? 0) >= usageLimit) {
    return { ok: false, discount: 0, reason: "This coupon has reached its usage limit" };
  }
  const minOrder = Number(coupon.minOrder ?? 0);
  if (minOrder > 0 && ctx.amount < minOrder) {
    return { ok: false, discount: 0, reason: `Add services worth ₹${Math.round(minOrder)} or more to use this coupon` };
  }
  const services = listOf(coupon.applicableServices);
  if (services.length && !services.some((s) => ctx.serviceIds.includes(s))) {
    return { ok: false, discount: 0, reason: "This coupon does not apply to the selected service" };
  }
  const categories = listOf(coupon.applicableCategories);
  if (categories.length) {
    const names = new Set(
      [...ctx.categoryIds, ...(ctx.categoryNames ?? [])].map((v) => v.trim().toLowerCase()).filter(Boolean),
    );
    const matched = categories.some((c) => names.has(c.trim().toLowerCase()));
    if (!matched) return { ok: false, discount: 0, reason: "This coupon does not apply to the selected category" };
  }
  const discount = couponDiscountFor(coupon, ctx.amount);
  if (discount <= 0) return { ok: false, discount: 0, reason: "This coupon gives no discount on this booking" };
  return { ok: true, discount };
}

export function couponApplies(coupon: Coupon, ctx: CouponContext, now = Date.now()): boolean {
  return checkCoupon(coupon, ctx, now).ok;
}

/* ── invoice numbering ───────────────────────────────────────────── */

/** Indian financial year for a timestamp, e.g. Dec 2026 → "2026-27". */
export function financialYear(timestamp = Date.now()): string {
  const india = new Date(timestamp + 5.5 * 60 * 60 * 1000);
  const year = india.getUTCFullYear();
  const month = india.getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

/** Required format: Kaamdaar/2027-28/0000001 */
export function invoiceNumberFor(fy: string, seq: number): string {
  return `Kaamdaar/${fy}/${String(Math.max(1, Math.trunc(seq))).padStart(7, "0")}`;
}

export interface MonthlyGstRow {
  period: string;
  invoices: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  totalGst: number;
  grandTotal: number;
}

/** Group paid/completed invoice rows into monthly, quarterly or annual GST summaries. */
export function gstSummary(
  bookings: Array<{
    completedAt?: number;
    paidAt?: number;
    createdAt: number;
    invoiceNumber?: string;
    subtotal?: number;
    taxableAmount?: number;
    amount: number;
    discount?: number;
    cgst?: number;
    sgst?: number;
    totalGst?: number;
    grandTotal?: number;
  }>,
  period: "monthly" | "quarterly" | "annual",
): MonthlyGstRow[] {
  const map = new Map<string, MonthlyGstRow>();
  for (const b of bookings) {
    if (!b.invoiceNumber && !b.paidAt) continue;
    const at = b.paidAt ?? b.completedAt ?? b.createdAt;
    const date = new Date(at + 5.5 * 60 * 60 * 1000);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    let key: string;
    if (period === "annual") key = `FY ${financialYear(at)}`;
    else if (period === "quarterly") {
      const q = Math.floor((month - 1) / 3) + 1;
      key = `${year} Q${q}`;
    } else key = `${year}-${String(month).padStart(2, "0")}`;
    const bill = bookingBill(b);
    const row = map.get(key) ?? {
      period: key, invoices: 0, taxableAmount: 0, cgst: 0, sgst: 0, totalGst: 0, grandTotal: 0,
    };
    row.invoices += 1;
    row.taxableAmount = money(row.taxableAmount + bill.taxableAmount);
    row.cgst = money(row.cgst + bill.cgst);
    row.sgst = money(row.sgst + bill.sgst);
    row.totalGst = money(row.totalGst + bill.totalGst);
    row.grandTotal = money(row.grandTotal + bill.grandTotal);
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
}

/** Commission is always a percentage of the base price (after discount, before GST). */
export function commissionOnBase(base: number, ratePct: number): number {
  const safeBase = Number.isFinite(base) ? Math.max(0, base) : 0;
  const safeRate = Number.isFinite(ratePct) ? Math.max(0, ratePct) : 0;
  return Math.round((safeBase * safeRate) / 100);
}

/** Bill breakdown of a booking, with a sensible fallback for older rows. */
export function bookingBill(b: {
  subtotal?: number;
  discount?: number;
  taxableAmount?: number;
  amount: number;
  cgst?: number;
  sgst?: number;
  totalGst?: number;
  grandTotal?: number;
}): Pick<BillBreakdown, "subtotal" | "discount" | "taxableAmount" | "cgst" | "sgst" | "totalGst" | "grandTotal"> {
  if (typeof b.taxableAmount === "number" && typeof b.grandTotal === "number") {
    return {
      subtotal: Number(b.subtotal ?? (Number(b.taxableAmount) + Number(b.discount ?? 0))),
      discount: Number(b.discount ?? 0),
      taxableAmount: Number(b.taxableAmount),
      cgst: Number(b.cgst ?? 0),
      sgst: Number(b.sgst ?? 0),
      totalGst: Number(b.totalGst ?? Number(b.cgst ?? 0) + Number(b.sgst ?? 0)),
      grandTotal: Number(b.grandTotal),
    };
  }
  const total = money(Number(b.grandTotal ?? b.amount ?? 0));
  const subtotal = money(Number(b.subtotal ?? total));
  if (total > 0) {
    // Legacy rows stored a GST-inclusive total without a tax split. Derive the
    // 5% inclusive breakdown so every invoice shows tax details.
    const taxable = money(total / 1.05);
    const totalGst = money(total - taxable);
    const cgst = money(totalGst / 2);
    return {
      subtotal,
      discount: Math.max(0, money(subtotal - taxable)),
      taxableAmount: taxable,
      cgst,
      sgst: money(totalGst - cgst),
      totalGst,
      grandTotal: total,
    };
  }
  return {
    subtotal,
    discount: Number(b.discount ?? 0),
    taxableAmount: Number(b.taxableAmount ?? 0),
    cgst: Number(b.cgst ?? 0),
    sgst: Number(b.sgst ?? 0),
    totalGst: Number(b.totalGst ?? 0),
    grandTotal: total,
  };
}
