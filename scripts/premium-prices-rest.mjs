/**
 * Adds the `premiumPrice` rate to every service that does not have one yet.
 *
 * Rule matches the first rollout in premium-tiers.mjs: Premium is 1.5x the
 * Regular rate, rounded to the nearest ₹10 and ending in 9 (349 -> 519).
 * Existing premiumPrice values are left untouched. Pass --dry to only print.
 */
import { promises as fs } from "node:fs";
import path from "node:path";

const dry = process.argv.includes("--dry");

async function loadEnv(file) {
  try {
    const text = await fs.readFile(file, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    /* optional */
  }
}

await loadEnv(path.join(process.cwd(), ".env.local"));

const uri = (await fs.readFile(path.join(process.cwd(), "atlas-uri.txt"), "utf8")).trim();
if (!uri) throw new Error("atlas-uri.txt is empty");

function premiumPriceFor(regular) {
  return Math.round((regular * 1.5) / 10) * 10 - 1;
}

const dbName = (() => {
  if (process.env.MONGODB_DB?.trim()) return process.env.MONGODB_DB.trim();
  try {
    const probe = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, "https://"));
    const fromUri = decodeURIComponent(probe.pathname.replace(/^\//, "")).split("?")[0];
    if (fromUri) return fromUri;
  } catch {
    /* fall through */
  }
  return "kaamdaar";
})();
if (dbName !== "kaamdaar") throw new Error(`Refusing database '${dbName}'`);

const { MongoClient } = await import("mongodb");
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
await client.connect();
const db = client.db(dbName);
const services = await db
  .collection("services")
  .find({}, { projection: { id: 1, _id: 1, name: 1, price: 1, premiumPrice: 1 } })
  .sort({ _id: 1 })
  .toArray();

console.log(`database: ${dbName} | services: ${services.length} | mode: ${dry ? "dry run" : "apply"}`);

let updated = 0;
let skipped = 0;
for (const service of services) {
  const id = service._id ?? service.id;
  if (service.premiumPrice != null) {
    skipped += 1;
    continue;
  }
  const regular = Number(service.price);
  if (!Number.isFinite(regular) || regular <= 0) {
    console.log(`  ${id}: no usable price (${service.price ?? "missing"}) - skipped`);
    continue;
  }
  const premiumPrice = premiumPriceFor(regular);
  console.log(`  ${id}: ${regular} -> ${premiumPrice}${dry ? " (dry)" : ""}`);
  if (!dry) {
    await db.collection("services").updateOne(
      { _id: id },
      { $set: { premiumPrice, updatedAt: Date.now() } },
    );
  }
  updated += 1;
}

const remaining = await db.collection("services").countDocuments({ premiumPrice: { $exists: false } });
console.log(`${dry ? "would update" : "updated"}: ${updated} | already set: ${skipped} | still missing: ${remaining}`);
await client.close();
