/**
 * Wallet reads are owner-scoped. Commission is applied only by the verified
 * booking lifecycle; recharge is an admin action after payment verification.
 */
import { NextResponse } from "next/server";
import { listWhere, ready } from "../../../../server/db";
import { getWallet, rechargeWallet, type WalletTxn } from "../../../../server/wallet";
import { minWallet } from "../../../../server/settings";
import { isAuthed } from "../../../../lib/admin/auth";
import { firebaseIdentityFromRequest } from "../../../../server/firebase-auth";

export const instant = false;

export async function GET(req: Request, ctx: { params: Promise<{ providerId: string }> }) {
  await ready();
  const { providerId } = await ctx.params;
  const admin = await isAuthed();
  if (!admin) {
    const identity = await firebaseIdentityFromRequest(req);
    if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
    if (identity.role !== "provider" || identity.accountId !== providerId) {
      return NextResponse.json({ error: "You can only view your own wallet" }, { status: 403 });
    }
  }
  const wallet = await getWallet(providerId);
  const txns = (await listWhere<WalletTxn>("walletTxns", { providerId }, (t) => t.providerId === providerId))
    .sort((a, b) => b.createdAt - a.createdAt);
  const minimum = await minWallet();
  return NextResponse.json({ wallet: { ...wallet, minimum }, txns, minimum });
}

export async function POST(req: Request, ctx: { params: Promise<{ providerId: string }> }) {
  await ready();
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "Only an administrator can verify and credit a wallet recharge" }, { status: 403 });
  }
  const { providerId } = await ctx.params;
  let body: { kind?: string; amount?: number; paymentId?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const amount = Number(body.amount);
  if (body.kind !== "recharge" || !Number.isFinite(amount) || amount <= 0 || amount > 100000) {
    return NextResponse.json({ error: "A verified positive recharge amount is required" }, { status: 422 });
  }
  const paymentId = typeof body.paymentId === "string" && body.paymentId.trim()
    ? body.paymentId.trim().slice(0, 128)
    : undefined;
  const wallet = await rechargeWallet(providerId, amount, paymentId);
  return NextResponse.json({ wallet });
}
