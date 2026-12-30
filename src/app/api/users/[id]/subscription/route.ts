/**
 * Kaamdaar Plus subscription — 10% off all bookings for 30 days.
 * GET returns the current plan; POST subscribes or cancels.
 */
import { NextResponse } from "next/server";
import { get, patch, ready } from "../../../../../server/db";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import { safeUser } from "../../../../../server/public-data";
import type { User } from "../../../../../lib/types";

export const PLAN_ID = "kaamdaar_plus";
export const PLAN_DISCOUNT_PERCENT = 10;
export const PLAN_PRICE = 99;
export const PLAN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type SubscriptionPlan = {
  plan: string;
  active: boolean;
  discountPercent: number;
  price: number;
  startedAt?: number;
  expiresAt?: number;
  cancelledAt?: number;
};

type SubscriptionUser = User & { subscriptionPlan?: SubscriptionPlan };

async function ownUser(req: Request, userId: string): Promise<SubscriptionUser | null> {
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity || identity.role !== "customer" || identity.accountId !== userId) return null;
  return get<SubscriptionUser>("users", userId);
}

function withActiveFlag(plan: SubscriptionPlan | undefined): SubscriptionPlan {
  const base: SubscriptionPlan = plan ?? {
    plan: PLAN_ID,
    active: false,
    discountPercent: PLAN_DISCOUNT_PERCENT,
    price: PLAN_PRICE,
  };
  const active = Boolean(base.active) && Number(base.expiresAt ?? 0) > Date.now();
  return { ...base, active };
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const user = await ownUser(req, id);
  if (!user) return NextResponse.json({ error: "You can only view your own subscription" }, { status: 403 });
  return NextResponse.json({ subscription: withActiveFlag(user.subscriptionPlan) });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const user = await ownUser(req, id);
  if (!user) return NextResponse.json({ error: "You can only change your own subscription" }, { status: 403 });
  let body: { action?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const now = Date.now();
  let subscription: SubscriptionPlan;
  if (body.action === "cancel") {
    subscription = { ...withActiveFlag(user.subscriptionPlan), active: false, cancelledAt: now };
  } else {
    const current = withActiveFlag(user.subscriptionPlan);
    const startFrom = current.active && current.expiresAt ? Number(current.expiresAt) : now;
    subscription = {
      plan: PLAN_ID,
      active: true,
      discountPercent: PLAN_DISCOUNT_PERCENT,
      price: PLAN_PRICE,
      startedAt: current.active && current.startedAt ? current.startedAt : now,
      expiresAt: startFrom + PLAN_DAYS * DAY_MS,
    };
  }
  const updated = await patch<SubscriptionUser>("users", id, { subscriptionPlan: subscription });
  if (!updated) return NextResponse.json({ error: "User not found" }, { status: 404 });
  return NextResponse.json({ subscription, user: safeUser(updated as SubscriptionUser & Record<string, unknown>) });
}
