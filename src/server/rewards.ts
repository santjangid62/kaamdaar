/**
 * Reward points and referral points share one balance:
 *  - rewardsPoints        total spendable points
 *  - referralPoints       the part of the total earned from referrals
 *  - referralBookingsLeft real completed bookings left in the referral window
 *
 * Rules:
 *  - Creating a booking deducts only points the customer redeems.
 *  - The referral window advances only on a real completed booking. Cancelled
 *    bookings and auto-created recurring follow-ups do not count.
 *  - Unused referral points expire when the window reaches zero.
 *  - A cancelled booking returns its redeemed points once.
 */
import { get, patch, uid } from "./db";
import type { Booking } from "../lib/types";

export type RewardAccount = {
  rewardsPoints?: number;
  referralPoints?: number;
  referralBookingsLeft?: number;
  rewardsHistory?: Array<Record<string, unknown>>;
  rewardsAwardedBookings?: string[];
  rewardsRefundedBookings?: string[];
  referralCountedBookings?: string[];
};

const MAX_HISTORY = 100;
const MAX_BOOKING_IDS = 300;

function whole(value: unknown): number {
  const n = Math.floor(Number(value ?? 0));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function historyOf(account: RewardAccount): Array<Record<string, unknown>> {
  return Array.isArray(account.rewardsHistory) ? account.rewardsHistory : [];
}

function historyEntry(
  type: "earn" | "redeem" | "referral" | "expire" | "refund",
  points: number,
  now: number,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return { id: uid("rwd"), type, points, at: now, ...extra };
}

export type RewardWallet = {
  /** Stored total points. */
  total: number;
  /** Normal points that are always usable. */
  regular: number;
  /** Referral points inside an open window. */
  referral: number;
  /** Closed-window referral points that are not usable. */
  expired: number;
  /** Stored referral bucket, clamped to the total. */
  storedReferral: number;
  /** Completed bookings left in the referral window. */
  left: number;
};

/** Split the stored balance without changing it. Closed-window referral points are not usable. */
export function readRewards(account: RewardAccount): RewardWallet {
  const total = whole(account.rewardsPoints);
  const storedReferral = Math.min(whole(account.referralPoints), total);
  const left = whole(account.referralBookingsLeft);
  const referral = left > 0 ? storedReferral : 0;
  return {
    total,
    regular: total - storedReferral,
    referral,
    expired: storedReferral - referral,
    storedReferral,
    left,
  };
}

/** Quote the points a new booking may redeem. */
export function quoteRedemption(account: RewardAccount, maxPoints: number, useRewards: boolean) {
  const wallet = readRewards(account);
  const usable = wallet.regular + wallet.referral;
  const used = useRewards ? Math.min(usable, Math.max(0, Math.floor(maxPoints))) : 0;
  return { wallet, used, referralUsed: Math.min(used, wallet.referral) };
}

/** User patch for points redeemed on a new booking. */
export function redemptionPatch(
  account: RewardAccount,
  used: number,
  referralUsed: number,
  bookingId: string,
  now = Date.now(),
): Record<string, unknown> {
  if (used <= 0) return {};
  const wallet = readRewards(account);
  const history = [...historyOf(account), historyEntry("redeem", -used, now, { bookingId })];
  // Clean up legacy closed-window referral points only when they are persisted here.
  if (wallet.expired > 0) history.push(historyEntry("expire", -wallet.expired, now));
  return {
    rewardsPoints: Math.max(0, wallet.total - wallet.expired - used),
    referralPoints: Math.max(0, wallet.referral - referralUsed),
    rewardsHistory: history.slice(-MAX_HISTORY),
  };
}

/** True only for bookings auto-created by a recurring series, not the first booking. */
function isRecurringFollowUp(booking: Booking): boolean {
  return Boolean(booking.recurringParentId);
}

/**
 * Settle a completed booking. Earn points are credited once per booking, and
 * the referral window advances once per real completed booking.
 */
export async function settleCompletedBookingRewards(booking: Booking): Promise<void> {
  const account = await get<RewardAccount>("users", booking.userId);
  if (!account) return;
  const now = Date.now();
  const wallet = readRewards(account);
  const history = [...historyOf(account)];
  const data: Record<string, unknown> = {};
  let points = wallet.total;
  let referralPoints = wallet.storedReferral;

  // 1. Earn points: 1 point per ₹100 of booking value.
  const awarded = stringList(account.rewardsAwardedBookings);
  if (!awarded.includes(booking.id)) {
    const value = Number(booking.grandTotal ?? booking.amount ?? 0);
    const earned = Number.isFinite(value) ? Math.max(1, Math.floor(value / 100)) : 1;
    points += earned;
    history.push(historyEntry("earn", earned, now, { bookingId: booking.id }));
    data.rewardsAwardedBookings = [...awarded, booking.id].slice(-MAX_BOOKING_IDS);
  }

  // 2. Referral window: one slot per real completed booking.
  const counted = stringList(account.referralCountedBookings);
  if (!isRecurringFollowUp(booking) && !counted.includes(booking.id)) {
    const left = Math.max(0, wallet.left - 1);
    if (wallet.left > 0) data.referralBookingsLeft = left;
    // Window closed: expire all remaining referral points, including stale ones.
    const expireNow = left === 0 ? referralPoints : 0;
    if (expireNow > 0) {
      history.push(historyEntry("expire", -expireNow, now, { bookingId: booking.id }));
      points = Math.max(0, points - expireNow);
      referralPoints = 0;
    }
    data.referralPoints = referralPoints;
    data.referralCountedBookings = [...counted, booking.id].slice(-MAX_BOOKING_IDS);
  }

  if (Object.keys(data).length === 0) return;
  data.rewardsPoints = points;
  data.rewardsHistory = history.slice(-MAX_HISTORY);
  await patch("users", booking.userId, data);
}

/**
 * Refund points redeemed on a cancelled booking, once per booking. The
 * referral window does not change. Referral points return to the referral
 * bucket only while the window is open; after it closes they return as normal
 * points so they are not lost.
 */
export async function refundCancelledBookingRewards(booking: Booking): Promise<void> {
  const used = whole(booking.rewardsUsed);
  if (used <= 0) return;
  const account = await get<RewardAccount>("users", booking.userId);
  if (!account) return;
  const refunded = stringList(account.rewardsRefundedBookings);
  if (refunded.includes(booking.id)) return;

  const wallet = readRewards(account);
  const now = Date.now();
  const referralUsed = Math.min(used, whole(booking.referralPointsUsed));
  const returnedReferral = wallet.left > 0 ? referralUsed : 0;
  const history = [...historyOf(account)];
  // Persist the expiry of stale closed-window referral points so they cannot
  // become usable again later.
  if (wallet.expired > 0) history.push(historyEntry("expire", -wallet.expired, now));
  history.push(historyEntry("refund", used, now, { bookingId: booking.id }));
  await patch("users", booking.userId, {
    rewardsPoints: wallet.total - wallet.expired + used,
    referralPoints: wallet.referral + returnedReferral,
    rewardsRefundedBookings: [...refunded, booking.id].slice(-MAX_BOOKING_IDS),
    rewardsHistory: history.slice(-MAX_HISTORY),
  });
}
