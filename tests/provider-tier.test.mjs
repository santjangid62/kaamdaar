import { strict as assert } from "node:assert";
import test from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { register } from "node:module";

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

process.env.MONGODB_URI = "";
process.env.VERCEL = "1";
const DATA_DIR = "/tmp/kaamdaar-tier-data";
process.env.KAAMDAAR_DATA_DIR = DATA_DIR;
const DB_FILE = path.join(DATA_DIR, "db.json");

const { amountForTier, priceForTier, tierMatches, providerTierOf } = await import("../src/lib/pricing.ts");
const { matchProvidersInRings } = await import("../src/lib/match.ts");
const { advanceProviderDispatch } = await import("../src/server/dispatch.ts");

const POINT = { lat: 26.9124, lng: 75.7873 };

async function resetStore(store) {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify(store, null, 2), "utf8");
}

async function readStore() {
  return JSON.parse(await fs.readFile(DB_FILE, "utf8"));
}

function provider(id, tier) {
  return {
    id,
    name: `Pro ${id}`,
    phone: "+919000000000",
    services: ["kitchen-cleaning"],
    tier,
    lat: POINT.lat,
    lng: POINT.lng,
    city: "Jaipur",
    rating: 4.5,
    jobs: 100,
    experience: 3,
    verified: true,
    availabilityStatus: "available",
    locationUpdatedAt: Date.now(),
    activeBookingId: "",
  };
}

function store(tierPreference) {
  const now = Date.now();
  return {
    seeded: true,
    settings: { min_wallet: { id: "min_wallet", value: "200" } },
    wallets: {
      prem: { id: "prem", providerId: "prem", balance: 500 },
      reg: { id: "reg", providerId: "reg", balance: 500 },
    },
    providers: { prem: provider("prem", "premium"), reg: provider("reg", "regular") },
    bookings: {
      b1: {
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
        tierPreference,
        status: "dispatched",
        createdAt: now,
        dispatchedAt: now,
        originPoint: POINT,
        offerExpiresAt: now - 1,
        dispatchStartedAt: now,
        dispatchDeadlineAt: now + 5 * 60_000,
        dispatchQueueIds: ["prem", "reg"],
        dispatchRingKm: 0,
        notifiedIds: [],
        dispatchRingIds: [],
        missedProviderIds: [],
        rejectedProviderIds: [],
        providerOfferHistory: [],
        events: [],
      },
    },
    notifications: {},
    walletTxns: {},
  };
}

test("premium uses premiumPrice, regular uses base price", () => {
  const service = { price: 149, premiumPrice: 399 };
  assert.equal(priceForTier(service, "regular"), 149);
  assert.equal(priceForTier(service, "premium"), 399);
  assert.equal(priceForTier({ price: 149 }, "premium"), 149, "no premium rate falls back to base");
  assert.equal(amountForTier([service, { price: 100, premiumPrice: 250 }], "premium"), 649);
});

test("tier preference decides who matches", () => {
  assert.equal(tierMatches("premium", "premium"), true);
  assert.equal(tierMatches("premium", "regular"), false);
  assert.equal(tierMatches("regular", "premium"), false);
  assert.equal(tierMatches("both", "premium"), true);
  assert.equal(tierMatches(undefined, "regular"), true);
  assert.equal(providerTierOf({}), "regular");
  assert.equal(providerTierOf({ tier: "premium" }), "premium");
});

test("nearby match keeps only the requested tier", () => {
  const roster = [provider("prem", "premium"), provider("reg", "regular")];
  assert.deepEqual(
    matchProvidersInRings(roster, "kitchen-cleaning", POINT, "premium").map((m) => m.provider.id),
    ["prem"],
  );
  assert.deepEqual(
    matchProvidersInRings(roster, "kitchen-cleaning", POINT, "regular").map((m) => m.provider.id),
    ["reg"],
  );
});

test("premium-only booking notifies Premium Pros only", async () => {
  await resetStore(store("premium"));
  await advanceProviderDispatch("b1");
  const after = await readStore();
  assert.deepEqual(after.bookings.b1.notifiedIds, ["prem"]);
});

test("regular-only booking notifies Regular Pros only", async () => {
  await resetStore(store("regular"));
  await advanceProviderDispatch("b1");
  const after = await readStore();
  assert.deepEqual(after.bookings.b1.notifiedIds, ["reg"]);
});

test("both-tier booking notifies Premium and Regular Pros", async () => {
  await resetStore(store("both"));
  await advanceProviderDispatch("b1");
  const after = await readStore();
  assert.deepEqual([...after.bookings.b1.notifiedIds].sort(), ["prem", "reg"]);
});
