/** Settings lookups used by API routes (defaults match DB_DESIGN.md). */
import { get, ready } from "./db";
import { MIN_WALLET_BALANCE } from "../lib/wallet-policy";

export async function commissionRate(): Promise<number> {
  await ready();
  const row = await get<{ value: string }>("settings", "commission_rate");
  const value = Number(row?.value ?? "10");
  return Number.isFinite(value) && value > 0 ? value : 10;
}

export async function minWallet(): Promise<number> {
  await ready();
  const row = await get<{ value: string }>("settings", "min_wallet");
  // Keep the fallback aligned with the agreed minimum wallet policy.
  const fallback = String(MIN_WALLET_BALANCE);
  const value = Number(row?.value ?? fallback);
  return Number.isFinite(value) && value >= 0 ? value : MIN_WALLET_BALANCE;
}
