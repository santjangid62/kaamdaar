/**
 * Access rules for uploaded files (/api/uploads/<id>).
 *
 * - A provider's profile photo is public.
 * - KYC documents are private: Admin (cookie session), the owner Provider
 *   (device session Bearer token), or — for the police verification
 *   certificate only — a customer with an accepted booking of that provider.
 * - A short-lived signed link (issued only to the authenticated owner or
 *   Admin, for opening PDFs in an external viewer) is also accepted.
 */
import { all, get } from "./db";
import { isAuthed } from "../lib/admin/auth";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "./firebase-auth";
import type { Booking, Provider } from "../lib/types";
import { createHmac, timingSafeEqual } from "node:crypto";

export const DOC_FIELDS = ["docAadhaar", "docDrivingLicence", "docPoliceVerification", "docAddressProof"] as const;
const ACCEPTED_STATUSES = new Set([
  "accepted", "scheduled", "enroute", "arrived", "in_progress", "pending_confirm", "completed",
]);

function last10(phone: string): string {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length > 10 ? d.slice(-10) : d;
}

function signingSecret(): string {
  return process.env.DEVICE_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET || "kaamdaar-upload-dev";
}

export function uploadUrl(id: string): string {
  return `/api/uploads/${id}`;
}

/** Create a short-lived signed URL for a private upload (PDF viewing). */
export function signUploadUrl(id: string, ttlSeconds = 180): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", signingSecret()).update(`${id}.${exp}`).digest("hex");
  return `${uploadUrl(id)}?exp=${exp}&sig=${sig}`;
}

function validSignature(id: string, url: URL): boolean {
  const exp = Number(url.searchParams.get("exp") ?? "");
  const sig = url.searchParams.get("sig") ?? "";
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000) || !/^[a-f0-9]{64}$/i.test(sig)) return false;
  const expected = createHmac("sha256", signingSecret()).update(`${id}.${exp}`).digest();
  const actual = Buffer.from(sig, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export type UploadAccess =
  | { status: "public" | "allowed"; providers?: Array<Provider & { phone?: string }> }
  | { status: "missing" | "unauthenticated" | "forbidden" };

let _providersCache: { at: number; rows: Array<Provider & { phone?: string }> } | null = null;
async function cachedProviders(): Promise<Array<Provider & { phone?: string }>> {
  const now = Date.now();
  if (_providersCache && now - _providersCache.at < 30_000) return _providersCache.rows;
  const rows = await all<Provider & { phone?: string }>("providers");
  _providersCache = { at: now, rows };
  return rows;
}

export async function checkUploadAccess(
  req: Request,
  id: string,
  options: { allowCustomerBooking?: boolean; allowSigned?: boolean } = {},
): Promise<UploadAccess> {
  if (!/^upl_[a-z0-9]+$/i.test(id)) return { status: "missing" };
  const row = await get<{ id: string; mime?: string; data?: string }>("uploads", id);
  if (!row?.data) return { status: "missing" };
  const url = uploadUrl(id);

  // Public check: is this upload referenced as a profile photo or UPI QR?
  // Done with a single providers scan; short-circuit once found.
  const providers = await cachedProviders();
  if (providers.some((p) => p.profilePhoto === url || p.upiQrCode === url)) {
    return { status: "public", providers };
  }

  if (options.allowSigned && validSignature(id, new URL(req.url))) return { status: "allowed", providers };

  if (await isAuthed()) return { status: "allowed", providers };

  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return { status: "unauthenticated" };

  if (identity.role === "provider") {
    // Look up the owner directly by account id instead of scanning all rows.
    let own: (Provider & { phone?: string }) | null = null;
    if (identity.accountId) {
      own = await get<Provider & { phone?: string }>("providers", identity.accountId);
      if (own && normalizeIndianPhone(own.phone ?? "") !== identity.phone) own = null;
    }
    if (!own) {
      own = providers.find((p) => last10(p.phone ?? "") === last10(identity.phone) && last10(identity.phone).length === 10) ?? null;
    }
    if (own && DOC_FIELDS.some((key) => (own as unknown as Record<string, unknown>)[key] === url)) return { status: "allowed", providers };
    return { status: "forbidden" };
  }

  if (options.allowCustomerBooking && identity.role === "customer" && identity.accountId) {
    // Only scan providers/bookings for the police-verification certificate case.
    const owners = providers.filter((p) => p.docPoliceVerification === url);
    if (owners.length > 0) {
      const bookings = await all<Booking>("bookings");
      const hasBooking = bookings.some((b) =>
        b.userId === identity.accountId &&
        owners.some((p) => p.id === b.providerId) &&
        ACCEPTED_STATUSES.has(b.status),
      );
      if (hasBooking) return { status: "allowed", providers };
    }
  }
  return { status: "forbidden" };
}