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

process.env.MONGODB_URI = "";
process.env.VERCEL = "1";

const DATA_DIR = "/tmp/kaamdaar-missed-bookings-data";
process.env.KAAMDAAR_DATA_DIR = DATA_DIR;
const DB_FILE = path.join(DATA_DIR, "db.json");

const { buildSection } = await import("../src/server/sections.ts");

async function resetStore(store) {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify(store, null, 2), "utf8");
}

test("missed-bookings section lists offers that expired without provider response", async () => {
  const now = Date.now();
  await resetStore({
    users: {
      u1: { id: "u1", phone: "+919000000011", firstName: "Asha", lastName: "Verma", createdAt: now - 5000 },
    },
    providers: {
      p1: { id: "p1", name: "Pro One", phone: "+919000000021", verified: true, services: ["kitchen-cleaning"], lat: 26.9124, lng: 75.7873 },
      p2: { id: "p2", name: "Pro Two", phone: "+919000000022", verified: true, services: ["kitchen-cleaning"], lat: 26.92, lng: 75.79 },
    },
    bookings: {
      b1: {
        id: "b1",
        userId: "u1",
        phone: "+919000000011",
        serviceId: "kitchen-cleaning",
        serviceName: "Kitchen Cleaning",
        providerId: "",
        providerName: "",
        address: { label: "Home", line1: "1 Test Road", city: "Jaipur", pincode: "302001" },
        mode: "instant",
        date: "2026-12-19",
        slot: "ASAP",
        amount: 349,
        status: "dispatched",
        createdAt: now - 60_000,
        missedProviderIds: ["p1"],
        providerOfferHistory: [
          { providerId: "p1", outcome: "missed", at: now - 30_000 },
          { providerId: "p2", outcome: "rejected", at: now - 20_000 },
        ],
        rejectedProviderIds: ["p2"],
        notifiedIds: [],
        events: [],
      },
    },
  });

  const section = await buildSection("missed-bookings");
  assert.ok(section, "section must exist");
  assert.equal(section.title, "Missed Bookings");
  assert.equal(section.rows.length, 1, "only the missed offer is listed, not rejected offers");
  const row = section.rows[0];
  assert.equal(row.provider, "Pro One");
  assert.equal(row.customer, "Asha Verma");
  assert.equal(row.service, "Kitchen Cleaning");
  assert.equal(row.outcome, "Missed — no response");
  assert.equal(row.bookingStatus, "dispatched");
  assert.equal(section.kpis?.find((k) => k.label === "Missed offers")?.value, "1");
});
