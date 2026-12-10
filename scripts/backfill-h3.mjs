// Backfill H3 cells for existing providers and bookings.
// Usage:
//   MONGODB_URI="..." node scripts/backfill-h3.mjs
// Without MONGODB_URI it operates on .data/db.json (local dev).
import { promises as fs } from "node:fs";
import path from "node:path";

// h3-js is ESM; load via dynamic import so this .mjs runs under Node.
const { latLngToCell } = await import("h3-js");
function cell(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  try { return latLngToCell(lat, lng, 8); } catch { return null; }
}

const MONGODB_URI = process.env.MONGODB_URI?.trim() || "";

if (MONGODB_URI) {
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const dbName = process.env.MONGODB_DB?.trim() || "kaamdaar";
  const db = client.db(dbName);
  // providers
  const providers = await db.collection("providers").find({}).toArray();
  let pCount = 0;
  for (const p of providers) {
    const c = cell(p.lat, p.lng);
    const update = {};
    if (c && p.h3Cell !== c) update.h3Cell = c;
    if (Number.isFinite(p.lat) && Number.isFinite(p.lng) && (!p.location || !Array.isArray(p.location.coordinates))) {
      update.location = { type: "Point", coordinates: [p.lng, p.lat] };
    }
    if (Object.keys(update).length) {
      await db.collection("providers").updateOne({ _id: p._id }, { $set: update });
      pCount++;
    }
  }
  // bookings
  const bookings = await db.collection("bookings").find({}).toArray();
  let bCount = 0;
  for (const b of bookings) {
    const lat = b.originPoint?.lat ?? b.address?.lat;
    const lng = b.originPoint?.lng ?? b.address?.lng;
    const c = cell(lat, lng);
    if (c && b.originH3Cell !== c) {
      await db.collection("bookings").updateOne({ _id: b._id }, { $set: { originH3Cell: c } });
      bCount++;
    }
  }
  console.log(`Backfilled ${pCount} providers and ${bCount} bookings in MongoDB.`);
  await client.close();
} else {
  const file = path.join(process.cwd(), ".data", "db.json");
  const raw = await fs.readFile(file, "utf8");
  const store = JSON.parse(raw);
  let pCount = 0, bCount = 0;
  for (const p of Object.values(store.providers ?? {})) {
    const c = cell(p.lat, p.lng);
    if (c && p.h3Cell !== c) { p.h3Cell = c; pCount++; }
    if (Number.isFinite(p.lat) && Number.isFinite(p.lng) && (!p.location || !Array.isArray(p.location?.coordinates))) {
      p.location = { type: "Point", coordinates: [p.lng, p.lat] }; pCount++;
    }
  }
  for (const b of Object.values(store.bookings ?? {})) {
    const lat = b.originPoint?.lat ?? b.address?.lat;
    const lng = b.originPoint?.lng ?? b.address?.lng;
    const c = cell(lat, lng);
    if (c && b.originH3Cell !== c) { b.originH3Cell = c; bCount++; }
  }
  await fs.writeFile(file, JSON.stringify(store, null, 2), "utf8");
  console.log(`Backfilled ${pCount} providers and ${bCount} bookings in .data/db.json.`);
}