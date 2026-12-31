/**
 * Focused tests for the admin permission gates.
 *
 * Covers:
 *  - hasPermission() semantics (null/undefined, missing, present, wildcard).
 *  - SLUG_PERMISSION entries added for the recently gated pages.
 *  - Every SLUG_PERMISSION value is a known permission module.
 *  - COLLECTION_PERMISSION values are known modules.
 *
 * Run with: node --test admin-permissions.test.mjs
 */
import { strict as assert } from "node:assert";
import test from "node:test";

const {
  hasPermission,
  SLUG_PERMISSION,
  COLLECTION_PERMISSION,
} = await import("../src/lib/admin/permissions.ts");

const KNOWN_MODULES = new Set([
  "bookings",
  "customers",
  "providers",
  "services",
  "finance",
  "cms",
  "reports",
  "settings",
  "admins",
  "complaints",
  "operations",
]);

test("hasPermission: null/undefined -> false", () => {
  assert.equal(hasPermission(null, "bookings"), false);
  assert.equal(hasPermission(undefined, "bookings"), false);
});

test("hasPermission: missing module -> false", () => {
  assert.equal(hasPermission(["bookings"], "services"), false);
});

test("hasPermission: present module -> true", () => {
  assert.equal(hasPermission(["bookings", "services"], "services"), true);
});

test("hasPermission: wildcard grants all", () => {
  assert.equal(hasPermission(["*"], "anything"), true);
});

test("SLUG_PERMISSION: recently added gates", () => {
  assert.equal(SLUG_PERMISSION["booking-test"], "bookings");
  assert.equal(SLUG_PERMISSION["system-logs"], "reports");
  assert.equal(SLUG_PERMISSION["activity-log"], "reports");
  assert.equal(SLUG_PERMISSION["test-login"], "settings");
  assert.equal(SLUG_PERMISSION["live-locations"], "bookings");
});

test("SLUG_PERMISSION: all values are known modules", () => {
  for (const [slug, mod] of Object.entries(SLUG_PERMISSION)) {
    assert.ok(KNOWN_MODULES.has(mod), `${slug} -> unknown module ${mod}`);
  }
});

test("COLLECTION_PERMISSION: all values are known modules", () => {
  for (const [coll, mod] of Object.entries(COLLECTION_PERMISSION)) {
    assert.ok(KNOWN_MODULES.has(mod), `${coll} -> unknown module ${mod}`);
  }
});

test("COLLECTION_PERMISSION: notifications -> operations", () => {
  assert.equal(COLLECTION_PERMISSION.notifications, "operations");
});