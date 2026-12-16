/**
 * Admin session + credentials for the Kaamdaar Admin Dashboard.
 *
 * The session is a signed, httpOnly cookie (HMAC-SHA256) — no database
 * round-trip needed, and a tampered value fails verification immediately.
 * Credentials come from env with dev defaults so the dashboard works out of
 * the box; set ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_SESSION_SECRET in
 * `.env.local` before going live.
 */
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { all, patch, ready } from "../../server/db";
import { verifyPassword, hashPassword } from "./password";
import { isSuperAuthed } from "../super-admin/auth";
import { safeEqualText } from "../../server/security";

export const ADMIN_COOKIE = "kaamdaar_admin_session";
const DEV_SECRET = "kaamdaar-dev-admin-secret-change-me";

// Test credentials are only allowed outside production.
const TEST_ADMIN_MODE = process.env.NODE_ENV !== "production" && process.env.TEST_AUTH_ENABLED === "true";
const ADMIN_EMAIL = TEST_ADMIN_MODE ? "admin@kaamdaar.com" : (process.env.ADMIN_EMAIL ?? "admin@kaamdaar.com");
const ADMIN_PASSWORD = TEST_ADMIN_MODE ? "Kaamdaar@123" : (process.env.ADMIN_PASSWORD ?? "");

function sessionSecret(): string {
  const configured = process.env.ADMIN_SESSION_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!configured || configured.length < 32) {
      throw new Error("ADMIN_SESSION_SECRET must be set with at least 32 characters in production");
    }
    return configured;
  }
  return configured || DEV_SECRET;
}

const HAS_PRODUCTION_ADMIN_CONFIG = Boolean(
  process.env.NODE_ENV !== "production" ||
  ((process.env.ADMIN_EMAIL?.trim()) &&
    process.env.ADMIN_PASSWORD &&
    process.env.ADMIN_SESSION_SECRET &&
    process.env.ADMIN_SESSION_SECRET.length >= 32),
);

export const isDevCredentials =
  process.env.NODE_ENV !== "production" &&
  ADMIN_EMAIL === "admin@kaamdaar.com" &&
  process.env.ADMIN_SESSION_SECRET === undefined;

export function isAdminAuthConfigured(): boolean {
  return process.env.NODE_ENV !== "production" || HAS_PRODUCTION_ADMIN_CONFIG;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function hmac(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function checkCredentials(email: string, password: string): boolean {
  if (!isAdminAuthConfigured()) return false;
  const a = Buffer.from(email.trim().toLowerCase());
  const b = Buffer.from(ADMIN_EMAIL.toLowerCase());
  const c = Buffer.from(password);
  const d = Buffer.from(ADMIN_PASSWORD);
  return a.length === b.length && timingSafeEqual(a, b) && c.length === d.length && timingSafeEqual(c, d);
}

/** Create a signed session token valid for 12 hours. */
export interface AdminSession {
  uid: string;
  email: string;
  role: string;
  permissions: string[];
  exp: number;
}

export function createSessionToken(admin: { uid: string; email: string; role: string; permissions: string[] }): string {
  if (!isAdminAuthConfigured()) throw new Error("Admin auth is not configured for production");
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ uid: admin.uid, email: admin.email, role: admin.role, permissions: admin.permissions, exp })).toString("base64url");
  return `${payload}.${hmac(payload)}`;
}

/** Parse + verify a session token; returns the session or null. */
export function parseSessionToken(token: string | undefined): AdminSession | null {
  if (!token || !isAdminAuthConfigured()) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  let expected: string;
  try { expected = hmac(payload); } catch { return null; }
  const given = Buffer.from(sig);
  const want = Buffer.from(expected);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as Partial<AdminSession>;
    if (typeof data.exp !== "number" || data.exp <= Date.now()) return null;
    // legacy tokens without uid → treat as full-access env admin
    const uid = typeof data.uid === "string" && data.uid ? data.uid : "env";
    const email = typeof data.email === "string" ? data.email : (process.env.ADMIN_EMAIL ?? "admin@kaamdaar.com");
    const role = typeof data.role === "string" ? data.role : "Super Admin";
    const permissions = Array.isArray(data.permissions) ? data.permissions.map(String) : (uid === "env" ? ["*"] : []);
    return { uid, email, role, permissions, exp: data.exp };
  } catch {
    return null;
  }
}

/** Verify a session token (signature + expiry). */
export function verifySessionToken(token: string | undefined): boolean {
  return parseSessionToken(token) !== null;
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  const s = parseSessionToken(store.get(ADMIN_COOKIE)?.value);
  if (s) return s;
  if (await isSuperAuthed()) {
    return { uid: "super", email: process.env.SUPER_ADMIN_EMAIL ?? "", role: "Super Admin", permissions: ["*"], exp: Date.now() + 12 * 60 * 60 * 1000 };
  }
  return null;
}

export function hasPermission(session: AdminSession | null, perm: string): boolean {
  if (!session) return false;
  if (session.permissions.includes("*")) return true;
  if (session.role === "Super Admin") return true;
  return session.permissions.includes(perm);
}

/** Authenticate an admin against the DB (or env fallback). */
export async function authenticateAdmin(emailIn: string, passwordIn: string): Promise<AdminSession | null> {
  await ready();
  const email = emailIn.trim().toLowerCase();
  type AdminRow = { id: string; name?: string; email: string; role?: string; status?: string; passwordHash?: string; permissions?: unknown };
  const rows = await all<AdminRow>("adminUsers");
  const user = rows.find((r) => String(r.email ?? "").toLowerCase() === email);
  if (user) {
    if (String(user.status ?? "Active").toLowerCase() !== "active") return null;
    const stored = typeof user.passwordHash === "string" ? user.passwordHash : "";
    let ok = false;
    if (stored) {
      ok = verifyPassword(passwordIn, stored);
    } else if (email === ADMIN_EMAIL.toLowerCase() && ADMIN_PASSWORD.length > 0 &&
        safeEqualText(passwordIn, ADMIN_PASSWORD) && isAdminAuthConfigured()) {
      // migrate legacy row: store hashed env password
      ok = true;
      try { await patch("adminUsers", user.id, { passwordHash: hashPassword(passwordIn), permissions: user.permissions ?? ["*"] }); } catch { /* ignore */ }
    }
    if (!ok) return null;
    const permsRaw = user.permissions;
    const permissions = Array.isArray(permsRaw)
      ? permsRaw.map(String)
      : typeof permsRaw === "string"
        ? permsRaw.split(",").map((s) => s.trim()).filter(Boolean)
        : (String(user.role ?? "") === "Super Admin" ? ["*"] : []);
    // update lastSeen
    try { await patch("adminUsers", user.id, { lastSeen: new Date().toISOString() }); } catch { /* ignore */ }
    return { uid: user.id, email: user.email, role: String(user.role ?? "Operations"), permissions, exp: Date.now() + SESSION_TTL_MS };
  }
  // env fallback (no DB row) — super admin access
  if (email === ADMIN_EMAIL.toLowerCase() && ADMIN_PASSWORD.length > 0 &&
      safeEqualText(passwordIn, ADMIN_PASSWORD) && isAdminAuthConfigured()) {
    return { uid: "env", email, role: "Super Admin", permissions: ["*"], exp: Date.now() + SESSION_TTL_MS };
  }
  return null;
}

/** Read and verify the session cookie (server components & API routes). */
export async function isAuthed(): Promise<boolean> {
  const store = await cookies();
  if (verifySessionToken(store.get(ADMIN_COOKIE)?.value)) return true;
  return await isSuperAuthed();
}
