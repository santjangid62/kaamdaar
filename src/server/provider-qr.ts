/** Unique, one-time Provider QR token + public verification helpers. */
import { randomBytes } from "node:crypto";
import { all, get, patch } from "./db";
import type { Provider } from "../lib/types";

export function newProviderQrToken(): string {
  return `KMD${randomBytes(8).toString("hex").toUpperCase()}`;
}

const PUBLIC_APP_URL = "https://kaamdaar.netlify.app";

function isLocalHost(hostname: string): boolean {
  return /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname);
}

/**
 * Public origin for QR links. A QR printed from a local or preview server must
 * still open the public verification page on a phone, so local hosts fall
 * back to the production app URL.
 */
function normalizeOrigin(origin: string): string {
  const configured = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    ""
  ).trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (!origin) return PUBLIC_APP_URL;
  try {
    const url = new URL(origin);
    if (isLocalHost(url.hostname)) return PUBLIC_APP_URL;
    return url.origin.replace(/\/+$/, "");
  } catch {
    return PUBLIC_APP_URL;
  }
}

/** Public URL encoded inside the Provider QR code. */
export function providerVerifyUrl(origin: string, token: string): string {
  return `${normalizeOrigin(origin)}/verify/provider/${encodeURIComponent(token)}`;
}

/** Human-readable Provider ID card number derived from the row id. */
export function providerIdCardNumber(provider: Pick<Provider, "id">): string {
  const suffix = String(provider.id ?? "").replace(/[^A-Za-z0-9]/g, "").slice(-6).toUpperCase() || "000000";
  return `KMD-PRO-${suffix}`;
}

/** A token that no existing Provider row uses. */
export async function generateUniqueProviderQrToken(): Promise<string> {
  const rows = await all<Provider>("providers");
  const used = new Set(rows.map((row) => String(row.qrCode ?? "")));
  let token = newProviderQrToken();
  while (!token || used.has(token)) token = newProviderQrToken();
  return token;
}

/**
 * Assign the one-time QR token to a Provider. An existing token is never
 * replaced, so the QR can be generated only once per Provider.
 */
export async function ensureProviderQr(providerId: string): Promise<{ provider: Provider | null; created: boolean }> {
  const existing = await get<Provider>("providers", providerId);
  if (!existing) return { provider: null, created: false };
  if (String(existing.qrCode ?? "").trim()) return { provider: existing, created: false };
  const token = await generateUniqueProviderQrToken();
  const updated = await patch<Provider>("providers", providerId, {
    qrCode: token,
    qrIssuedAt: Date.now(),
  });
  return { provider: updated, created: true };
}

/**
 * Admin-triggered regeneration: replace the Provider QR token with a new
 * unique token. The old QR/ID card stops verifying after this.
 */
export async function regenerateProviderQr(providerId: string): Promise<Provider | null> {
  const existing = await get<Provider>("providers", providerId);
  if (!existing) return null;
  const token = await generateUniqueProviderQrToken();
  return patch<Provider>("providers", providerId, {
    qrCode: token,
    qrIssuedAt: Date.now(),
  });
}
