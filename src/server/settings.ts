/** Settings lookups used by API routes (defaults match DB_DESIGN.md). */
import { all, get, ready } from "./db";
import { MIN_WALLET_BALANCE } from "../lib/wallet-policy";

const SETTINGS_CACHE_MS = 10_000;
const ALL_SETTINGS_CACHE_MS = 15_000;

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

let allSettingsCache: { value: Record<string, string>; at: number } | null = null;
/** All settings as `{ [id]: value }` for the public catalogue endpoint. */
export async function getSettingsMap(): Promise<Record<string, string>> {
  const now = Date.now();
  if (allSettingsCache && now - allSettingsCache.at < ALL_SETTINGS_CACHE_MS) {
    return { ...allSettingsCache.value };
  }
  await ready();
  const rows = await all<{ id: string; value?: unknown }>("settings");
  const map: Record<string, string> = {};
  for (const row of rows) map[row.id] = String(row.value ?? "");
  allSettingsCache = { value: map, at: now };
  return { ...map };
}

/** Clear cached settings so admin updates take effect quickly. */
export function clearSettingsCache(): void {
  minWalletCache = null;
  commissionRateCache = null;
  allSettingsCache = null;
}
