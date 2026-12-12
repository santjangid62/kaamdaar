/** Settings lookups used by API routes (defaults match DB_DESIGN.md). */
import { get, ready } from "./db";
import { MIN_WALLET_BALANCE } from "../lib/wallet-policy";

const SETTINGS_CACHE_MS = 10_000;

let minWalletCache: { value: number; at: number } | null = null;
export async function minWallet(): Promise<number> {
  const now = Date.now();
  if (minWalletCache && now - minWalletCache.at < SETTINGS_CACHE_MS) return minWalletCache.value;
  await ready();
  const row = await get<{ value: string }>("settings", "min_wallet");
  // Keep the fallback aligned with the agreed minimum wallet policy.
  const fallback = String(MIN_WALLET_BALANCE);
  const value = Number(row?.value ?? fallback);
  const resolved = Number.isFinite(value) && value >= 0 ? value : MIN_WALLET_BALANCE;
  minWalletCache = { value: resolved, at: now };
  return resolved;
}

let commissionRateCache: { value: number; at: number } | null = null;
export async function commissionRate(): Promise<number> {
  const now = Date.now();
  if (commissionRateCache && now - commissionRateCache.at < SETTINGS_CACHE_MS) return commissionRateCache.value;
  await ready();
  const row = await get<{ value: string }>("settings", "commission_rate");
  const value = Number(row?.value ?? "10");
  const resolved = Number.isFinite(value) && value > 0 ? value : 10;
  commissionRateCache = { value: resolved, at: now };
  return resolved;
}

/** Clear cached settings so admin updates take effect quickly. */
export function clearSettingsCache(): void {
  minWalletCache = null;
  commissionRateCache = null;
}