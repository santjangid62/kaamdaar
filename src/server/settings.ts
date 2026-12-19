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

let gstCache: { value: { enabled: boolean; gstRate: number; cgstRate: number; sgstRate: number }; at: number } | null = null;
/** Live GST configuration (Admin → GST & Tax Settings). */
export async function gstConfig(): Promise<{ enabled: boolean; gstRate: number; cgstRate: number; sgstRate: number }> {
  const now = Date.now();
  if (gstCache && now - gstCache.at < SETTINGS_CACHE_MS) return gstCache.value;
  const map = await getSettingsMap();
  const flag = String(map.gst_enabled ?? "true").trim().toLowerCase();
  const enabled = !["false", "0", "no", "off"].includes(flag);
  const gstRate = Number(map.gst_rate ?? "5");
  const cgstRate = Number(map.cgst_rate ?? "2.5");
  const sgstRate = Number(map.sgst_rate ?? "2.5");
  const value = {
    enabled,
    gstRate: Number.isFinite(gstRate) && gstRate >= 0 ? gstRate : 5,
    cgstRate: Number.isFinite(cgstRate) && cgstRate >= 0 ? cgstRate : 2.5,
    sgstRate: Number.isFinite(sgstRate) && sgstRate >= 0 ? sgstRate : 2.5,
  };
  gstCache = { value, at: now };
  return value;
}

/** Clear cached settings so admin updates take effect quickly. */
export function clearSettingsCache(): void {
  minWalletCache = null;
  commissionRateCache = null;
  allSettingsCache = null;
  gstCache = null;
}
