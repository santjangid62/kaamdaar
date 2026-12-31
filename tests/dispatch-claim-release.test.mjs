import { strict as assert } from "node:assert";
import test from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";

// Force the file store (no Mongo) and isolate data under /tmp.
process.env.MONGODB_URI = "";
process.env.VERCEL = "1";

const DATA_DIR = "/tmp/kaamdaar-data";
const DB_FILE = path.join(DATA_DIR, "db.json");

const { claimDispatchAdvance, releaseProviderBooking } = await import("../src/server/db.ts");

async function resetStore(store) {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify(store ?? {}, null, 2), "utf8");
}

async function readStore() {
  const raw = await fs.readFile(DB_FILE, "utf8");
  return JSON.parse(raw);
}

function withTimeout(promise, ms = 5000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timed out")), ms)),
  ]);
}

test("claimDispatchAdvance claims a dispatched booking and persists changes", async () => {
  await resetStore({
    bookings: {
      b1: { id: "b1", status: "dispatched", providerId: "", offerExpiresAt: 1000 },
    },
  });
  const claimed = await withTimeout(claimDispatchAdvance("b1", 1000, { providerId: "p1", dispatchRingKm: 2 }));
  assert.equal(claimed, true);
  const store = await readStore();
  assert.equal(store.bookings.b1.providerId, "p1");
  assert.equal(store.bookings.b1.dispatchRingKm, 2);
});

test("claimDispatchAdvance returns false on mismatched offerExpiresAt", async () => {
  await resetStore({
    bookings: {
      b1: { id: "b1", status: "dispatched", providerId: "", offerExpiresAt: 1000 },
    },
  });
  const claimed = await withTimeout(claimDispatchAdvance("b1", 999, { providerId: "p1" }));
  assert.equal(claimed, false);
  const store = await readStore();
  assert.equal(store.bookings.b1.providerId, "");
});

test("claimDispatchAdvance returns false once already claimed (idempotent)", async () => {
  await resetStore({
    bookings: {
      b1: { id: "b1", status: "dispatched", providerId: "", offerExpiresAt: 1000 },
    },
  });
  assert.equal(await withTimeout(claimDispatchAdvance("b1", 1000, { providerId: "p1" })), true);
  assert.equal(await withTimeout(claimDispatchAdvance("b1", 1000, { providerId: "p2" })), false);
  const store = await readStore();
  assert.equal(store.bookings.b1.providerId, "p1");
});

test("claimDispatchAdvance returns false for non-dispatched status", async () => {
  await resetStore({
    bookings: {
      b1: { id: "b1", status: "accepted", providerId: "", offerExpiresAt: 1000 },
    },
  });
  const claimed = await withTimeout(claimDispatchAdvance("b1", 1000, { providerId: "p1" }));
  assert.equal(claimed, false);
});

test("releaseProviderBooking clears active booking and sets available", async () => {
  await resetStore({
    providers: {
      p1: { id: "p1", activeBookingId: "b1", availabilityStatus: "busy" },
    },
  });
  await withTimeout(releaseProviderBooking("p1", "b1"));
  const store = await readStore();
  assert.equal(store.providers.p1.activeBookingId, "");
  assert.equal(store.providers.p1.availabilityStatus, "available");
});

test("releaseProviderBooking is a no-op on mismatched bookingId", async () => {
  await resetStore({
    providers: {
      p1: { id: "p1", activeBookingId: "b2", availabilityStatus: "busy" },
    },
  });
  await withTimeout(releaseProviderBooking("p1", "b1"));
  const store = await readStore();
  assert.equal(store.providers.p1.activeBookingId, "b2");
  assert.equal(store.providers.p1.availabilityStatus, "busy");
});

test("concurrent claim and release resolve without hanging", async () => {
  await resetStore({
    bookings: {
      b1: { id: "b1", status: "dispatched", providerId: "", offerExpiresAt: 1000 },
    },
    providers: {
      p1: { id: "p1", activeBookingId: "b1", availabilityStatus: "busy" },
    },
  });
  await withTimeout(Promise.all([
    claimDispatchAdvance("b1", 1000, { providerId: "p1" }),
    releaseProviderBooking("p1", "b1"),
  ]));
});
