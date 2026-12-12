/**
 * Provider wallet top-up requests.
 *
 * A Pro sends a request with the amount, the payment method and an optional
 * UPI/cash reference. The request stays `pending` until an Admin approves it.
 * Approval is the only step that credits the wallet.
 */
import { NextResponse } from "next/server";
import { all, get, insert, patch, ready, uid } from "../../../server/db";
import { isAuthed } from "../../../lib/admin/auth";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../server/firebase-auth";
import { minWallet } from "../../../server/settings";
import { rechargeWallet, type WalletTxn } from "../../../server/wallet";
import type { Provider } from "../../../lib/types";

export const instant = false;

export type WalletTopup = {
  id: string;
  providerId: string;
  providerName: string;
  phone: string;
  amount: number;
  method: "upi" | "cash";
  reference: string;
  status: "pending" | "approved" | "rejected";
  createdAt: number;
  processedAt?: number;
  adminNote?: string;
};

/** Resolve the signed-in provider from the web session cookie. */
async function ownProvider(req: Request): Promise<Provider | null> {
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return null;
  const providers = await all<Provider>("providers");
  return providers.find((p) => normalizeIndianPhone(p.phone ?? "") === identity.phone) ?? null;
}

export async function GET(req: Request) {
  await ready();
  const admin = await isAuthed();
  const minimum = await minWallet();
  if (admin) {
    const rows = (await all<WalletTopup>("walletTopups"))
      .sort((a, b) => b.createdAt - a.createdAt);
    return NextResponse.json({ requests: rows, minimum, scope: "admin" });
  }
  const provider = await ownProvider(req);
  if (!provider) return NextResponse.json({ error: "Provider sign-in is required" }, { status: 401 });
  const rows = (await all<WalletTopup>("walletTopups"))
    .filter((row) => row.providerId === provider.id)
    .sort((a, b) => b.createdAt - a.createdAt);
  return NextResponse.json({ requests: rows, minimum, scope: "provider" });
}

export async function POST(req: Request) {
  await ready();
  if (await isAuthed()) {
    return NextResponse.json({ error: "Top-up requests come from the provider app" }, { status: 403 });
  }
  const provider = await ownProvider(req);
  if (!provider) return NextResponse.json({ error: "Provider sign-in is required" }, { status: 401 });
  let body: { amount?: number; method?: string; reference?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const amount = Math.round(Number(body.amount));
  const method = body.method === "cash" ? "cash" : body.method === "upi" ? "upi" : "";
  if (!Number.isFinite(amount) || amount < 100 || amount > 100000) {
    return NextResponse.json({ error: "Top-up amount ₹100 se ₹1,00,000 ke beech hona chahiye" }, { status: 422 });
  }
  if (!method) {
    return NextResponse.json({ error: "Payment method (UPI or cash) is required" }, { status: 422 });
  }
  const reference = String(body.reference ?? "").trim().slice(0, 80);

  const existing = (await all<WalletTopup>("walletTopups")).find(
    (row) => row.providerId === provider.id && row.status === "pending" && row.amount === amount,
  );
  if (existing) {
    return NextResponse.json({ request: existing, message: "Same amount ka request already pending hai." });
  }

  const request = await insert<Record<string, unknown>>("walletTopups", {
    id: uid("wtop"),
    providerId: provider.id,
    providerName: provider.name ?? "Provider",
    phone: provider.phone ?? "",
    amount,
    method,
    reference,
    status: "pending",
    createdAt: Date.now(),
  }) as unknown as WalletTopup;
  return NextResponse.json({ request }, { status: 201 });
}

export async function PATCH(req: Request) {
  await ready();
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "Only an administrator can approve a top-up" }, { status: 403 });
  }
  let body: { requestId?: string; action?: "approve" | "reject"; adminNote?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const requestId = String(body.requestId ?? "");
  const request = await get<WalletTopup>("walletTopups", requestId);
  if (!request) return NextResponse.json({ error: "Top-up request not found" }, { status: 404 });
  if (request.status !== "pending") {
    return NextResponse.json({ error: "This request is already closed" }, { status: 409 });
  }
  if (body.action !== "approve" && body.action !== "reject") {
    return NextResponse.json({ error: "action must be approve or reject" }, { status: 422 });
  }

  if (body.action === "reject") {
    const updated = await patch<WalletTopup>("walletTopups", requestId, {
      status: "rejected",
      processedAt: Date.now(),
      adminNote: String(body.adminNote ?? "").slice(0, 200),
    });
    return NextResponse.json({ request: updated });
  }

  // The ledger id is the request id, so a retried approve cannot credit twice.
  const alreadyCredited = (await all<WalletTxn>("walletTxns"))
    .some((txn) => txn.paymentId === request.id && txn.kind === "recharge");
  if (!alreadyCredited) {
    await rechargeWallet(request.providerId, request.amount, request.id);
  }
  const updated = await patch<WalletTopup>("walletTopups", requestId, {
    status: "approved",
    processedAt: Date.now(),
    adminNote: String(body.adminNote ?? "").slice(0, 200),
  });
  await insert("notifications", {
    id: uid("ntf"),
    type: "wallet_topup",
    title: "Wallet top-up approved",
    message: `₹${request.amount} top-up approved. Balance updated.`,
    providerId: request.providerId,
    readAt: null,
  });
  return NextResponse.json({ request: updated });
}
