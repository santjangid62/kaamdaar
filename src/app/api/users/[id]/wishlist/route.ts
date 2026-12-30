/** GET / POST /api/users/:id/wishlist — the customer's saved services. */
import { NextResponse } from "next/server";
import { get, patch, ready } from "../../../../../server/db";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import type { User } from "../../../../../lib/types";

type WishlistUser = User & { wishlist?: string[] };

async function ownUser(req: Request, userId: string): Promise<WishlistUser | null> {
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity || identity.role !== "customer" || identity.accountId !== userId) return null;
  return get<WishlistUser>("users", userId);
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const user = await ownUser(req, id);
  if (!user) return NextResponse.json({ error: "You can only view your own wishlist" }, { status: 403 });
  return NextResponse.json({ wishlist: Array.isArray(user.wishlist) ? user.wishlist : [] });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const user = await ownUser(req, id);
  if (!user) return NextResponse.json({ error: "You can only change your own wishlist" }, { status: 403 });
  let body: { serviceId?: string; action?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const serviceId = String(body.serviceId ?? "").trim().slice(0, 120);
  if (!serviceId) return NextResponse.json({ error: "serviceId is required" }, { status: 422 });
  const current = Array.isArray(user.wishlist) ? user.wishlist : [];
  const exists = current.includes(serviceId);
  let next: string[];
  if (body.action === "add") next = exists ? current : [...current, serviceId];
  else if (body.action === "remove") next = current.filter((sid) => sid !== serviceId);
  else next = exists ? current.filter((sid) => sid !== serviceId) : [...current, serviceId];
  next = [...new Set(next)].slice(-100);
  const updated = await patch<WishlistUser>("users", id, { wishlist: next });
  if (!updated) return NextResponse.json({ error: "User not found" }, { status: 404 });
  return NextResponse.json({ wishlist: next, saved: next.includes(serviceId) });
}
