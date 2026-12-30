/**
 * Reward flow checks against the local app modules and file store.
 *
 *   node scripts/test-rewards.mjs
 *
 * Uses a temporary KAAMDAAR_DATA_DIR so the real local data is never touched.
 */
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";

// Resolve extensionless TS imports, and stub next/headers so admin routes can
// be called with a test session cookie.
const loaderSource = `
const headersStub = "data:text/javascript," + encodeURIComponent(
  "export async function cookies(){const c=globalThis.__TEST_COOKIES||{};return{get:(n)=>(n in c?{value:c[n]}:undefined)};} export async function headers(){return new Headers();}"
);
export async function resolve(specifier, context, next) {
  if (specifier === "next/headers") return { url: headersStub, shortCircuit: true };
  if (specifier === "next/server") return next("next/server.js", context);
  try { return await next(specifier, context); }
  catch (error) {
    if (specifier.startsWith(".") && !/\\\\.[cm]?[jt]sx?$/.test(specifier)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        try { return await next(specifier + ext, context); } catch {}
      }
    }
    throw error;
  }
}
`;
register(new URL("data:text/javascript," + encodeURIComponent(loaderSource)));

process.env.MONGODB_URI = "";
process.env.NODE_ENV = "test";
process.env.CRON_SECRET = "reward-test-cron-secret";
process.env.DEVICE_SESSION_SECRET = "reward-test-device-session-secret-123456";
delete process.env.ADMIN_SESSION_SECRET;
const DATA_DIR = path.join(os.tmpdir(), `kaamdaar-rewards-test-${process.pid}`);
process.env.KAAMDAAR_DATA_DIR = DATA_DIR;
const DB_FILE = path.join(DATA_DIR, "db.json");

const { get, patch } = await import("../src/server/db.ts");
const { clearCatalogCache } = await import("../src/server/catalog.ts");
const { clearSettingsCache } = await import("../src/server/settings.ts");
const { readRewards, quoteRedemption, redemptionPatch, settleCompletedBookingRewards, refundCancelledBookingRewards } =
  await import("../src/server/rewards.ts");
const { applyReferralForNewUser } = await import("../src/server/referrals.ts");
const { createDeviceSession } = await import("../src/server/device-sessions.ts");
const { createSessionToken, ADMIN_COOKIE } = await import("../src/lib/admin/auth.ts");
const { advanceProviderDispatch } = await import("../src/server/dispatch.ts");
const { sweepNoShows } = await import("../src/server/no-show.ts");
const bookingsRoute = await import("../src/app/api/bookings/route.ts");
const bookingIdRoute = await import("../src/app/api/bookings/[id]/route.ts");
const adminCancelRoute = await import("../src/app/api/admin/cancellation-requests/route.ts");
const adminDataRoute = await import("../src/app/api/admin/data/[collection]/[id]/route.ts");
const cronRoute = await import("../src/app/api/cron/scheduled-bookings/route.ts");

const SITE_KEYS = [
  "site_name", "site_tagline", "site_description", "brand_navy", "brand_blue",
  "brand_orange", "brand_background", "home_hero_title_en", "home_hero_subtitle_en",
  "home_hero_title_hi", "home_hero_subtitle_hi",
];
const ONLINE_SERVICE = {
  id: "svc_online", name: "Test Online Service", category: "General", tagline: "",
  description: "", includes: [], excludes: [], duration: "60 min", durationMinutes: 60,
  deliveryMode: "online", price: 500, unit: "per task", popular: false, active: true,
  order: 0, parent: "",
};
const ONLINE_ADDRESS = { id: "a1", label: "Home", line1: "1 Test Road", city: "Jaipur", pincode: "302001" };

function baseStore() {
  const settings = {
    catalog_schema_version: { id: "catalog_schema_version", value: "1" },
    billing_schema_version: { id: "billing_schema_version", value: "1" },
    min_wallet: { id: "min_wallet", value: "0" },
  };
  for (const key of SITE_KEYS) settings[key] = { id: key, value: "x" };
  return {
    seeded: true, settings,
    services: { svc_online: { ...ONLINE_SERVICE } },
    categories: {}, subcategories: {}, adminUsers: {},
    users: {}, bookings: {}, providers: {}, wallets: {}, walletTxns: {},
    notifications: {}, auditLogs: {}, deviceSessions: {}, coupons: {}, couponAds: {},
    serviceAreas: {}, idempotencyKeys: {}, reviews: {},
  };
}

function customer(id, extra = {}) {
  return {
    id, role: "customer", status: "active", firstName: "Test", lastName: "User",
    phone: `+91880000${id.replace(/\D/g, "").slice(-4).padStart(4, "0")}`,
    createdAt: Date.now(), ...extra,
  };
}

async function resetStore(store) {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify(store, null, 2), "utf8");
  clearCatalogCache();
  clearSettingsCache();
  globalThis.__TEST_COOKIES = {};
}

async function customerAuth(user) {
  const created = await createDeviceSession({
    accountId: user.id, role: "customer", phone: user.phone,
    uid: `test:${user.id}`, deviceId: `device-${user.id}`, deviceName: "Test device",
  });
  assert.ok(created.token, "device session token created");
  return `Bearer ${created.token}`;
}

function adminCookies() {
  const token = createSessionToken({ uid: "env", email: "admin@test", role: "Super Admin", permissions: ["*"] });
  globalThis.__TEST_COOKIES = { [ADMIN_COOKIE]: token };
}

function redeemedUser(extra = {}) {
  return customer("u1", {
    rewardsPoints: 2, referralPoints: 1, referralBookingsLeft: 3,
    rewardsHistory: [{ id: "rwd_seed", type: "redeem", points: -8, bookingId: "b1" }],
    ...extra,
  });
}

function booking(overrides = {}) {
  return {
    id: "b1", userId: "u1", phone: "+918800000001",
    serviceId: "svc_online", serviceName: "Test Online Service", deliveryMode: "online",
    mode: "instant", date: "2026-12-29", slot: "ASAP",
    amount: 100, grandTotal: 100, rewardsUsed: 8, referralPointsUsed: 4,
    status: "dispatched", providerId: "", providerName: "",
    address: ONLINE_ADDRESS, createdAt: Date.now(),
    notifiedIds: [], dispatchQueueIds: [], dispatchRingIds: [],
    missedProviderIds: [], rejectedProviderIds: [], providerOfferHistory: [], events: [],
    ...overrides,
  };
}

async function assertRefundedOnce() {
  const user = await get("users", "u1");
  assert.equal(user.rewardsPoints, 10, "all 8 redeemed points returned (2 + 8)");
  assert.equal(user.referralPoints, 5, "referral portion returns to the referral bucket");
  assert.equal(user.referralBookingsLeft, 3, "cancellation does not change the window");
  assert.ok(!(user.referralCountedBookings ?? []).includes("b1"), "cancelled booking is not counted");
  assert.equal((user.rewardsHistory ?? []).filter((row) => row.type === "refund" && row.bookingId === "b1").length, 1);
}

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL  ${name}`);
    console.error(error);
  }
}

await test("referral credit is applied once per new customer", async () => {
  await resetStore({
    ...baseStore(),
    users: {
      ref: customer("ref", { referralCode: "REF123", rewardsPoints: 0 }),
      new1: customer("new1", { phone: "+918800001111" }),
    },
  });
  assert.equal(await applyReferralForNewUser({ id: "new1", phone: "+918800001111" }, "REF123"), true);
  assert.equal(await applyReferralForNewUser({ id: "new1", phone: "+918800001111" }, "REF123"), false);
  const ref = await get("users", "ref");
  assert.equal(ref.rewardsPoints, 5);
  assert.equal(ref.referralPoints, 5);
  assert.equal(ref.referralBookingsLeft, 3);
  assert.equal((ref.rewardsHistory ?? []).filter((row) => row.type === "referral").length, 1);
});

await test("closed-window referral points do not revive on a new referral", async () => {
  await resetStore({
    ...baseStore(),
    users: {
      ref: customer("ref", { referralCode: "REF123", rewardsPoints: 5, referralPoints: 5, referralBookingsLeft: 0 }),
      new1: customer("new1", { phone: "+918800001111" }),
    },
  });
  await applyReferralForNewUser({ id: "new1", phone: "+918800001111" }, "REF123");
  const ref = await get("users", "ref");
  assert.equal(ref.rewardsPoints, 5, "old closed-window 5 points stay expired");
  assert.equal(ref.referralPoints, 5, "only the new referral points are live");
  assert.equal(ref.referralBookingsLeft, 3);
});

await test("redeem on a new booking deducts points and does not advance the window", async () => {
  const user = customer("u1", {
    phone: "+918800000001", referralCode: "MYCODE", rewardsPoints: 0,
    addresses: [ONLINE_ADDRESS],
  });
  const newUser = customer("new1", { phone: "+918800001111" });
  await resetStore({ ...baseStore(), users: { u1: user, new1: newUser } });
  await applyReferralForNewUser({ id: "new1", phone: "+918800001111" }, "MYCODE");
  const auth = await customerAuth(user);
  const res = await bookingsRoute.POST(new Request("http://localhost/api/bookings", {
    method: "POST",
    headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify({ serviceId: "svc_online", useRewards: true, address: ONLINE_ADDRESS }),
  }));
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.booking.rewardsUsed, 5);
  assert.equal(body.booking.referralPointsUsed, 5);
  const after = await get("users", "u1");
  assert.equal(after.rewardsPoints, 0);
  assert.equal(after.referralPoints, 0);
  assert.equal(after.referralBookingsLeft, 3, "window waits for a completed booking");
  assert.equal((await get("bookings", body.booking.id))?.rewardsUsed, 5);
});

await test("cancellation path: customer cancels a booking and gets points back once", async () => {
  await resetStore({ ...baseStore(), users: { u1: redeemedUser() }, bookings: { b1: booking() } });
  const user = await get("users", "u1");
  const auth = await customerAuth(user);
  const res = await bookingIdRoute.PATCH(new Request("http://localhost/api/bookings/b1", {
    method: "PATCH",
    headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify({ patch: { status: "cancelled", cancellationReason: "Test cancel" } }),
  }), { params: Promise.resolve({ id: "b1" }) });
  assert.equal(res.status, 200, await res.clone().text());
  await assertRefundedOnce();
  // Second refund call must not double the points.
  await refundCancelledBookingRewards(await get("bookings", "b1"));
  await assertRefundedOnce();
});

await test("cancellation path: approved admin cancellation request refunds points", async () => {
  await resetStore({
    ...baseStore(), users: { u1: redeemedUser() },
    bookings: { b1: booking({ status: "accepted", cancellationRequest: { status: "pending", reason: "Provider unavailable" } }) },
  });
  adminCookies();
  const res = await adminCancelRoute.PATCH(new Request("http://localhost/api/admin/cancellation-requests", {
    method: "PATCH", headers: { "content-type": "application/json" },
    body: JSON.stringify({ bookingId: "b1", decision: "approved" }),
  }));
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal((await get("bookings", "b1")).status, "cancelled");
  await assertRefundedOnce();
});

await test("cancellation path: admin edits booking status to cancelled and refunds points", async () => {
  await resetStore({
    ...baseStore(), users: { u1: redeemedUser() },
    bookings: { b1: booking({ status: "accepted" }) },
  });
  adminCookies();
  const res = await adminDataRoute.PATCH(new Request("http://localhost/api/admin/data/bookings/b1", {
    method: "PATCH", headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "cancelled" }),
  }), { params: Promise.resolve({ collection: "bookings", id: "b1" }) });
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal((await get("bookings", "b1")).status, "cancelled");
  await assertRefundedOnce();
});

await test("cancellation path: scheduled dispatch failure refunds points", async () => {
  const now = Date.now();
  await resetStore({
    ...baseStore(), users: { u1: redeemedUser() },
    bookings: {
      b1: booking({
        mode: "scheduled", status: "dispatched", providerId: "",
        scheduledAt: now + 60 * 60_000, date: "2099-01-01", slot: "10:00 AM",
        offerExpiresAt: now - 1000, dispatchDeadlineAt: now - 1000,
        dispatchStartedAt: now - 6 * 60_000, dispatchRingKm: 5, dispatchRingIds: [],
      }),
    },
  });
  await advanceProviderDispatch("b1");
  assert.equal((await get("bookings", "b1")).status, "cancelled");
  await assertRefundedOnce();
});

await test("cancellation path: cron cancels an expired scheduled booking and refunds points", async () => {
  const now = Date.now();
  await resetStore({
    ...baseStore(), users: { u1: redeemedUser() },
    bookings: {
      b1: booking({
        mode: "scheduled", status: "scheduled", providerId: "",
        scheduledAt: now - 60_000, scheduledAssignmentAt: now - 6 * 3600_000,
        scheduledAssignmentStatus: "waiting", date: "2020-01-01", slot: "10:00 AM",
      }),
    },
  });
  const res = await cronRoute.GET(new Request("http://localhost/api/cron/scheduled-bookings", {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  }));
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal((await get("bookings", "b1")).status, "cancelled");
  await assertRefundedOnce();
});

await test("cancellation path: customer-absent no-show sweep refunds points", async () => {
  const now = Date.now();
  await resetStore({
    ...baseStore(), users: { u1: redeemedUser() },
    providers: { p1: { id: "p1", verified: true, activeBookingId: "b1", availabilityStatus: "busy" } },
    bookings: {
      b1: booking({ status: "arrived", providerId: "p1", arrivedAt: now - 31 * 60_000 }),
    },
  });
  const result = await sweepNoShows(now);
  assert.equal(result.customerNoShows, 1);
  assert.equal((await get("bookings", "b1")).status, "cancelled");
  await assertRefundedOnce();
});

await test("refund after the window closes returns usable points", async () => {
  await resetStore({
    ...baseStore(),
    users: { u1: customer("u1", { rewardsPoints: 2, referralPoints: 1, referralBookingsLeft: 0 }) },
    bookings: { b1: booking() },
  });
  await refundCancelledBookingRewards(await get("bookings", "b1"));
  const user = await get("users", "u1");
  assert.equal(user.rewardsPoints, 9, "8 refunded points plus the 1 normal point; the 1 expired point stays out");
  assert.equal(user.referralPoints, 0, "closed referral points do not reopen");
  const wallet = readRewards(user);
  assert.equal(wallet.regular + wallet.referral, 9, "all returned points are usable");
});

await test("unused referral points expire after three completed bookings", async () => {
  await resetStore({
    ...baseStore(),
    users: { u1: customer("u1", { rewardsPoints: 5, referralPoints: 5, referralBookingsLeft: 3 }) },
  });
  for (const id of ["c1", "c2"]) {
    await settleCompletedBookingRewards(booking({ id, userId: "u1", status: "completed", rewardsUsed: 0, referralPointsUsed: 0 }));
  }
  let user = await get("users", "u1");
  assert.equal(user.referralBookingsLeft, 1);
  assert.equal(user.rewardsPoints, 7, "5 referral + 2 earned points");
  await settleCompletedBookingRewards(booking({ id: "c3", userId: "u1", status: "completed", rewardsUsed: 0, referralPointsUsed: 0 }));
  user = await get("users", "u1");
  assert.equal(user.referralBookingsLeft, 0);
  assert.equal(user.referralPoints, 0, "unused referral points expired");
  assert.equal(user.rewardsPoints, 3, "earned 3 points stay; 5 referral points expired");
  assert.equal((user.rewardsHistory ?? []).filter((row) => row.type === "expire").length, 1);
  // Another completion keeps the window closed and does not expire twice.
  await settleCompletedBookingRewards(booking({ id: "c4", userId: "u1", status: "completed", rewardsUsed: 0, referralPointsUsed: 0 }));
  user = await get("users", "u1");
  assert.equal(user.rewardsPoints, 4);
  assert.equal(user.referralBookingsLeft, 0);
  assert.equal((user.rewardsHistory ?? []).filter((row) => row.type === "expire").length, 1);
  // Completion is idempotent: same booking again does not earn or count again.
  await settleCompletedBookingRewards(booking({ id: "c4", userId: "u1", status: "completed", rewardsUsed: 0, referralPointsUsed: 0 }));
  assert.equal((await get("users", "u1")).rewardsPoints, 4);
  const wallet = readRewards(await get("users", "u1"));
  assert.equal(wallet.referral, 0, "closed referral points are not usable");
  assert.equal(quoteRedemption(await get("users", "u1"), 100, true).used, 4, "only normal points are redeemable");
});

await test("recurring follow-ups earn points but do not use a referral slot", async () => {
  await resetStore({
    ...baseStore(),
    users: { u1: customer("u1", { rewardsPoints: 5, referralPoints: 5, referralBookingsLeft: 3 }) },
  });
  await settleCompletedBookingRewards(booking({ id: "f1", userId: "u1", recurringParentId: "parent", grandTotal: 100, rewardsUsed: 0, referralPointsUsed: 0 }));
  let user = await get("users", "u1");
  assert.equal(user.referralBookingsLeft, 3, "follow-up does not use a slot");
  assert.equal(user.rewardsPoints, 6, "follow-up still earns 1 point");
  assert.ok(!(user.referralCountedBookings ?? []).includes("f1"));
  await settleCompletedBookingRewards(booking({ id: "parent", userId: "u1", grandTotal: 100, rewardsUsed: 0, referralPointsUsed: 0 }));
  user = await get("users", "u1");
  assert.equal(user.referralBookingsLeft, 2, "the first recurring booking uses one slot");
  assert.equal(user.referralPoints, 5);
});

await test("redemption helper uses only open referral points", async () => {
  const closed = { rewardsPoints: 10, referralPoints: 5, referralBookingsLeft: 0 };
  const quote = quoteRedemption(closed, 100, true);
  assert.equal(quote.used, 5, "closed referral points are excluded");
  assert.equal(quote.referralUsed, 0);
  const patchData = redemptionPatch(closed, quote.used, quote.referralUsed, "bx");
  assert.equal(patchData.rewardsPoints, 0, "expired points are removed and the 5 usable points are spent");
  assert.equal(patchData.referralPoints, 0);
  const open = { rewardsPoints: 10, referralPoints: 5, referralBookingsLeft: 2 };
  const openQuote = quoteRedemption(open, 3, true);
  assert.equal(openQuote.used, 3);
  assert.equal(openQuote.referralUsed, 3);
  const openPatch = redemptionPatch(open, 3, 3, "by");
  assert.equal(openPatch.rewardsPoints, 7);
  assert.equal(openPatch.referralPoints, 2, "referral bucket drops by the referral portion used");
});

await fs.rm(DATA_DIR, { recursive: true, force: true });
if (failures > 0) {
  console.error(`\n${failures} reward test(s) failed.`);
  process.exit(1);
}
console.log("\nAll reward flow checks passed.");
process.exit(0);
