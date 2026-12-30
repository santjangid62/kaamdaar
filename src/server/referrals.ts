/**
 * Referral rewards: every new customer who signs up with a referral code
 * gives the referrer 5 reward points (1 point = ₹1). Those points can be used
 * only in the referrer's next 3 bookings.
 */
import { find, get, insert, patch, uid } from "./db";
import { readRewards } from "./rewards";
import type { User } from "../lib/types";

export const REFERRAL_REWARD_POINTS = 5;
export const REFERRAL_USABLE_BOOKINGS = 3;

export function cleanReferralCode(value: unknown): string {
  return String(value ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 32);
}

type ReferralUser = User & {
  id: string;
  status?: string;
  rewardsPoints?: number;
  referralPoints?: number;
  rewardsHistory?: Array<Record<string, unknown>>;
};

/** Find the customer who owns a referral code. Self-referral is rejected. */
async function resolveReferrer(codeRaw: unknown, newPhone: string): Promise<ReferralUser | null> {
  const code = cleanReferralCode(codeRaw);
  if (!code) return null;
  const matches = await find<ReferralUser>(
    "users",
    (u) => String(u.referralCode ?? "").toUpperCase() === code,
  );
  return matches.find((u) =>
    u.role !== "provider" &&
    u.status !== "deleted" &&
    u.status !== "blocked" &&
    String(u.phone ?? "") !== newPhone,
  ) ?? null;
}

async function creditReferrer(referrerId: string, newUserId: string): Promise<void> {
  const referrer = await get<ReferralUser>("users", referrerId);
  if (!referrer) return;
  const history = Array.isArray(referrer.rewardsHistory) ? referrer.rewardsHistory : [];
  // A new account can credit its referrer only once.
  if (history.some((row) => row.type === "referral" && row.referredUserId === newUserId)) return;
  const wallet = readRewards(referrer);
  const now = Date.now();
  const nextHistory: Array<Record<string, unknown>> = [...history];
  // Old referral points from a closed window are already expired. Never let a
  // new referral reward reopen them.
  if (wallet.expired > 0) {
    nextHistory.push({ id: uid("rwd"), type: "expire", points: -wallet.expired, at: now });
  }
  nextHistory.push({
    id: uid("rwd"),
    type: "referral",
    points: REFERRAL_REWARD_POINTS,
    referredUserId: newUserId,
    at: now,
  });
  await patch("users", referrerId, {
    rewardsPoints: wallet.total - wallet.expired + REFERRAL_REWARD_POINTS,
    referralPoints: wallet.referral + REFERRAL_REWARD_POINTS,
    // A new referral reward starts a fresh 3-booking usage window.
    referralBookingsLeft: REFERRAL_USABLE_BOOKINGS,
    rewardsHistory: nextHistory.slice(-100),
  });
  try {
    await insert("notifications", {
      id: uid("ntf"),
      type: "referral_reward",
      title: "You earned referral reward points",
      message: `A new customer joined Kaamdaar with your referral code. ${REFERRAL_REWARD_POINTS} reward points were added to your account. Use them in your next ${REFERRAL_USABLE_BOOKINGS} bookings.`,
      userId: referrerId,
      userName: [referrer.firstName, referrer.lastName].filter(Boolean).join(" ") || referrer.phone || "Customer",
      phone: referrer.phone ?? "",
      platform: "Refer & Earn",
      readAt: null,
      createdAt: now,
    });
  } catch {
    // Reward credit is already saved; notification failure is not fatal.
  }
}

/**
 * Apply a referral code when a brand-new customer account is created.
 * Existing accounts are never re-credited, so a code cannot be reused.
 */
export async function applyReferralForNewUser(
  newUser: { id: string; phone?: string },
  codeRaw: unknown,
): Promise<boolean> {
  if (!newUser.id) return false;
  const account = await get<ReferralUser & { referredBy?: string }>("users", newUser.id);
  // An account can receive referral credit only once, on its first creation.
  if (!account || account.referredBy) return false;
  const referrer = await resolveReferrer(codeRaw, String(newUser.phone ?? ""));
  if (!referrer || referrer.id === newUser.id) return false;
  await patch("users", newUser.id, { referredBy: referrer.id });
  await creditReferrer(referrer.id, newUser.id);
  return true;
}
