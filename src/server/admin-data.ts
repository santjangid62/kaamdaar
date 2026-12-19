/** Shape guards shared by the admin data API routes. */
import type { Collection } from "./db";
import { hashPassword } from "../lib/admin/password";
import { clearCatalogCache } from "./catalog";
import { clearSettingsCache } from "./settings";
import { clearServiceAreaCache } from "./service-areas";

/** Never return password hashes or device push tokens to the browser. */
export function redactRow(collection: string, row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return row;
  if (collection === "adminUsers") {
    return {
      id: row.id,
      name: row.name ?? "",
      email: row.email ?? "",
      role: row.role ?? "",
      status: row.status ?? "Active",
      lastSeen: row.lastSeen ?? "",
    };
  }
  const safe = { ...row };
  delete safe.passwordHash;
  delete safe.fcmTokens;
  delete safe.fcmPlatform;
  return safe;
}

/** Admin-user fields only; optional password becomes a hash, never plaintext. */
export function cleanAdminUserBody(body: Record<string, unknown>): { ok: true; clean: Record<string, unknown> } | { ok: false; error: string } {
  const clean: Record<string, unknown> = {};
  for (const key of ["name", "role", "status"] as const) {
    if (typeof body[key] === "string") clean[key] = body[key].trim().slice(0, 80);
  }
  if (typeof body.email === "string") clean.email = body.email.trim().toLowerCase().slice(0, 160);
  if (typeof body.password === "string" && body.password.length > 0) {
    if (body.password.length < 6) return { ok: false, error: "Password must be at least 6 characters" };
    clean.passwordHash = hashPassword(body.password);
  }
  return { ok: true, clean };
}

/** Clear caches after admin catalogue/settings writes. */
export function clearAdminDataCaches(collection: Collection): void {
  if (collection === "services" || collection === "categories" || collection === "subcategories") clearCatalogCache();
  if (collection === "settings") clearSettingsCache();
  if (collection === "serviceAreas") clearServiceAreaCache();
}
