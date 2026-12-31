import { strict as assert } from "node:assert";
import test from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { register } from "node:module";

// The app imports TypeScript modules without file extensions (the bundler
// resolves them). Plain node needs the extension, so add it here.
register(
  new URL(
    "data:text/javascript," +
      encodeURIComponent(`
export async function resolve(specifier, context, next) {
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
`),
  ),
);

// Force the file store (no Mongo) and isolate data under /tmp.
process.env.MONGODB_URI = "";
process.env.VERCEL = "1";

const DATA_DIR = "/tmp/kaamdaar-no-show-data";
process.env.KAAMDAAR_DATA_DIR = DATA_DIR;
const DB_FILE = path.join(DATA_DIR, "db.json");

const { handleProviderNoShow, reportCustomerAbsent, sweepNoShows, NO_SHOW_PENALTY } =
  await import("../src/server/no-show.ts");

async function resetStore(store) {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify(store, null, 2), "utf8");
}

async function readStore() {
  return JSON.parse(await fs.readFile(DB_FILE, "utf8"));
}

function withTimeout(promise, ms = 8000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timed out")), ms)),
  ]);
}

const POINT = { lat: 26.9124, lng: 75.7873 };
const MINUTE = 60_000;

function provider(id, extra = {}) {
  return {
    id,
    name: `Pro ${id}`,
    phone: `+9190000000${id.slice(-1)}`,
    verified: true,
    availabilityStatus: "available",
    services: ["kitchen-cleaning"],
    lat: POINT.lat,
    lng: POINT.lng,
    locationUpdatedAt: Date.now(),
    activeBookingId: "",
    ...extra,
  };
}

function booking(overrides = {}) {
  const now = Date.now();
  return {
    id: "b1",
    userId: "u1",
    phone: "9000000001",
    serviceId: "kitchen-cleaning",
    serviceName: "Kitchen Cleaning",
    providerId: "",
    providerName: "",
    address: { label: "Home", line1: "1 Test Road", city: "Jaipur", pincode: "302001" },
    mode: "instant",
    date: "2026-12-11",
    slot: "ASAP",
    amount: 349,
    status: "accepted",
    createdAt: now - 40 * MINUTE,
    originPoint: POINT,
    dispatchQueueIds: ["p1", "p2"],
    rejectedProviderIds: [],
    providerOfferHistory: [],
    notifiedIds: [],
    events: [],
    ...overrides,
  };
}

function store(bookings) {
  return {
    seeded: true,
    settings: { min_wallet: { id: "min_wallet", value: "200" } },
    wallets: {
      p1: { id: "p1", providerId: "p1", balance: 500, updatedAt: Date.now() },
      p2: { id: "p2", providerId: "p2", balance: 500, updatedAt: Date.now() },
    },
    providers: {
      p1: provider("p1", { activeBookingId: "b1" }),
      p2: provider("p2"),
    },
    bookings,
    notifications: {},
    walletTxns: {},
  };
}

test("late Pro is cancelled, penalised once and the job goes to the next Pro", async () => {
  const late = booking({ providerId: "p1", providerName: "Pro p1", acceptedAt: Date.now() - 31 * MINUTE });
  await resetStore(store({ b1: late }));

  const handled = await withTimeout(handleProviderNoShow("b1"));
  assert.equal(handled, true);

  const after = await readStore();
  const row = after.bookings.b1;
  assert.equal(row.status, "dispatched", "job must go back into dispatch");
  assert.equal(row.noShowProviderId, "p1");
  assert.equal(row.dispatchRingKm, 1);
  assert.deepEqual(row.notifiedIds, ["p2"], "next eligible Pro must get the offer");
  assert.deepEqual(row.rejectedProviderIds, ["p1"]);
  assert.equal(after.wallets.p1.balance, 500 - NO_SHOW_PENALTY);
  assert.ok(after.walletTxns.penalty_b1, "penalty ledger entry is created");
  assert.equal(after.walletTxns.penalty_b1.amount, -NO_SHOW_PENALTY);
  assert.equal(after.providers.p1.activeBookingId, "", "late Pro is free to take other work");

  // A repeated sweep must not charge twice or move the job again.
  const again = await withTimeout(handleProviderNoShow("b1"));
  assert.equal(again, false);
  const afterRetry = await readStore();
  assert.equal(afterRetry.wallets.p1.balance, 500 - NO_SHOW_PENALTY);
  assert.equal(Object.keys(afterRetry.walletTxns).filter((id) => id.startsWith("penalty_")).length, 1);
});

test("no penalty before the arrival deadline", async () => {
  const early = booking({ providerId: "p1", acceptedAt: Date.now() - 5 * MINUTE });
  await resetStore(store({ b1: early }));

  assert.equal(await withTimeout(handleProviderNoShow("b1")), false);
  const after = await readStore();
  assert.equal(after.bookings.b1.status, "accepted");
  assert.equal(after.wallets.p1.balance, 500);
});

test("Pro still travelling with a fresh GPS ping is not a no-show", async () => {
  const now = Date.now();
  const travelling = booking({
    status: "enroute",
    providerId: "p1",
    acceptedAt: now - 35 * MINUTE,
    enrouteAt: now - 34 * MINUTE,
    // About 5 km away, pinged two minutes ago: roughly 12 minutes of driving left.
    livePoint: { lat: POINT.lat + 0.045, lng: POINT.lng },
    pingAt: now - 2 * MINUTE,
    etaMinutes: 12,
  });
  await resetStore(store({ b1: travelling }));

  assert.equal(await withTimeout(handleProviderNoShow("b1")), false);
  const after = await readStore();
  assert.equal(after.bookings.b1.status, "enroute", "job in motion must continue");
  assert.equal(after.wallets.p1.balance, 500, "no penalty while the Pro is on the way");
  assert.equal(after.providers.p1.activeBookingId, "b1", "Pro keeps the job while travelling");
});

test("a stale GPS ping does not protect a late Pro", async () => {
  const now = Date.now();
  const stalled = booking({
    status: "enroute",
    providerId: "p1",
    providerName: "Pro p1",
    acceptedAt: now - 45 * MINUTE,
    enrouteAt: now - 44 * MINUTE,
    livePoint: { lat: POINT.lat + 0.045, lng: POINT.lng },
    pingAt: now - 10 * MINUTE,
    etaMinutes: 12,
  });
  await resetStore(store({ b1: stalled }));

  assert.equal(await withTimeout(handleProviderNoShow("b1")), true);
  const after = await readStore();
  assert.equal(after.bookings.b1.status, "dispatched");
  assert.deepEqual(after.bookings.b1.notifiedIds, ["p2"]);
  assert.equal(after.wallets.p1.balance, 500 - NO_SHOW_PENALTY);
});

test("scheduled job accepted hours early is not a no-show before its slot", async () => {
  const early = booking({
    mode: "scheduled",
    status: "accepted",
    providerId: "p1",
    acceptedAt: Date.now() - 6 * 60 * MINUTE,
    scheduledAt: Date.now() + 2 * 60 * MINUTE,
  });
  await resetStore(store({ b1: early }));

  assert.equal(await withTimeout(handleProviderNoShow("b1")), false);
  const after = await readStore();
  assert.equal(after.bookings.b1.status, "accepted", "slot is still 2 hours away");
  assert.equal(after.wallets.p1.balance, 500);
});

test("scheduled job is a no-show 30 minutes after its slot", async () => {
  const late = booking({
    mode: "scheduled",
    status: "accepted",
    providerId: "p1",
    providerName: "Pro p1",
    acceptedAt: Date.now() - 6 * 60 * MINUTE,
    scheduledAt: Date.now() - 31 * MINUTE,
  });
  await resetStore(store({ b1: late }));

  assert.equal(await withTimeout(handleProviderNoShow("b1")), true);
  const after = await readStore();
  assert.equal(after.bookings.b1.status, "dispatched");
  assert.deepEqual(after.bookings.b1.notifiedIds, ["p2"]);
  assert.equal(after.wallets.p1.balance, 500 - NO_SHOW_PENALTY);
});

test("absent customer cancels after the wait with no provider penalty", async () => {
  const arrived = booking({
    id: "b2",
    status: "arrived",
    providerId: "p2",
    providerName: "Pro p2",
    acceptedAt: Date.now() - 20 * MINUTE,
    arrivedAt: Date.now() - 11 * MINUTE,
    startOtp: "123456",
    startOtpExpiresAt: Date.now() + 5 * MINUTE,
  });
  await resetStore(store({ b2: arrived }));

  const result = await withTimeout(reportCustomerAbsent("b2", "p2"));
  assert.deepEqual(result, { ok: true });

  const after = await readStore();
  const row = after.bookings.b2;
  assert.equal(row.status, "cancelled");
  assert.equal(row.cancelledBy, "system");
  assert.equal(row.customerNoShow, true);
  assert.equal(row.startOtp, undefined, "unused start OTP is cleared");
  assert.equal(after.wallets.p2.balance, 500, "customer no-show is not the Pro's fault");
  assert.equal(Object.keys(after.walletTxns).filter((id) => id.startsWith("penalty_")).length, 0);
});

test("the sweep cancels a job that waited too long after arrival", async () => {
  const waiting = booking({
    id: "b3",
    status: "arrived",
    providerId: "p2",
    acceptedAt: Date.now() - 50 * MINUTE,
    arrivedAt: Date.now() - 31 * MINUTE,
    startOtp: "654321",
  });
  await resetStore(store({ b3: waiting }));

  const result = await withTimeout(sweepNoShows());
  assert.equal(result.customerNoShows, 1);
  assert.equal(result.providerNoShows, 0);

  const after = await readStore();
  assert.equal(after.bookings.b3.status, "cancelled");
  assert.equal(after.bookings.b3.customerNoShow, true);
});
