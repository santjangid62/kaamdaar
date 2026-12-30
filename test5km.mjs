import { promises as fs } from "node:fs";
import path from "node:path";
import { register } from "node:module";
register(new URL("data:text/javascript," + encodeURIComponent(`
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
`)), );
process.env.MONGODB_URI = "";
process.env.VERCEL = "1";
const DATA_DIR = "/tmp/kaamdaar-5km-data";
process.env.KAAMDAAR_DATA_DIR = DATA_DIR;
const DB_FILE = path.join(DATA_DIR, "db.json");
const { advanceProviderDispatch } = await import("./src/server/dispatch.ts");
await fs.rm(DATA_DIR, { recursive: true, force: true });
await fs.mkdir(DATA_DIR, { recursive: true });
const point = { lat: 26.9124, lng: 75.7873 };
const providerPoint = { lat: 26.9570, lng: 75.7873 }; // ~4.96 km?
await fs.writeFile(DB_FILE, JSON.stringify({
  seeded: true,
  settings: { min_wallet: { id: "min_wallet", value: "200" } },
  wallets: { p1: { id: "p1", providerId: "p1", balance: 500, updatedAt: Date.now() } },
  providers: {
    p1: {
      id: "p1", phone: "+919000000002", verified: true,
      availabilityStatus: "available", services: ["kitchen-cleaning"],
      lat: providerPoint.lat, lng: providerPoint.lng,
      locationUpdatedAt: Date.now(), activeBookingId: ""
    }
  },
  bookings: {
    b1: {
      id: "b1", userId: "u1", serviceId: "kitchen-cleaning", serviceName: "Kitchen Cleaning",
      status: "dispatched", providerId: "", originPoint: point,
      dispatchQueueIds: ["p1"], dispatchRingIds: [], dispatchCursor: 0,
      dispatchRingKm: 0, dispatchNotifiedTotal: 0, notifiedIds: [],
      missedProviderIds: [], rejectedProviderIds: [], providerOfferHistory: [],
      dispatchStartedAt: Date.now() - 1000, dispatchDeadlineAt: Date.now() + 5*60000,
      offerExpiresAt: 1, createdAt: Date.now() - 1000, events: []
    }
  },
  notifications: {}
}, null, 2));
await advanceProviderDispatch("b1");
const store = JSON.parse(await fs.readFile(DB_FILE, "utf8"));
console.log("ringKm", store.bookings.b1.dispatchRingKm);
console.log("notified", store.bookings.b1.notifiedIds);
console.log("total", store.bookings.b1.dispatchNotifiedTotal);
