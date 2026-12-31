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
    if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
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

const DATA_DIR = "/tmp/kaamdaar-ring-zero-data";
process.env.KAAMDAAR_DATA_DIR = DATA_DIR;
const DB_FILE = path.join(DATA_DIR, "db.json");

const { advanceProviderDispatch } = await import("../src/server/dispatch.ts");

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

// Regression: a Pro standing exactly at the customer's point (distance 0)
// must get the offer in ring 1. The old ring maths used `distance > ring-1`,
// so distance 0 fell outside every ring below 5 km and the offer never came.
test("ring 1 notifies an available provider at distance 0", async () => {
  const now = Date.now();
  const point = { lat: 26.9124, lng: 75.7873 }; // Jaipur
  await resetStore({
    seeded: true,
    settings: { min_wallet: { id: "min_wallet", value: "200" } },
    wallets: {
      p1: { id: "p1", providerId: "p1", balance: 500, updatedAt: now },
    },
    providers: {
      p1: {
        id: "p1",
        phone: "+919000000002",
        verified: true,
        availabilityStatus: "available",
        services: ["kitchen-cleaning"],
        lat: point.lat,
        lng: point.lng,
        locationUpdatedAt: now,
        activeBookingId: "",
      },
    },
    bookings: {
      b1: {
        id: "b1",
        userId: "u1",
        serviceId: "kitchen-cleaning",
        serviceName: "Kitchen Cleaning",
        status: "dispatched",
        providerId: "",
        originPoint: point,
        dispatchQueueIds: ["p1"],
        dispatchRingIds: [],
        dispatchCursor: 0,
        dispatchRingKm: 0,
        dispatchNotifiedTotal: 0,
        notifiedIds: [],
        missedProviderIds: [],
        rejectedProviderIds: [],
        providerOfferHistory: [],
        dispatchStartedAt: now - 1000,
        dispatchDeadlineAt: now + 5 * 60_000,
        offerExpiresAt: 1,
        createdAt: now - 1000,
        events: [],
      },
    },
    notifications: {},
  });

  await withTimeout(advanceProviderDispatch("b1"));

  const store = await readStore();
  const booking = store.bookings.b1;
  assert.equal(booking.dispatchRingKm, 1, "offer must go out in ring 1");
  assert.deepEqual(booking.notifiedIds, ["p1"], "provider at the exact point must be notified");
  assert.equal(booking.dispatchNotifiedTotal, 1);
  assert.ok(booking.offerExpiresAt > Date.now(), "offer must stay open for a response");
});
