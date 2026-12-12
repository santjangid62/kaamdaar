/**
 * Sets the `premiumPrice` rate on every service from its Regular price.
 *
 * Rule: Premium is 1.5x the Regular rate, rounded to the exact nearest ₹10
 * (349 -> 520). The script recomputes existing values too, so a change to the
 * rule repairs rows written by an older run. Pass --dry to only print.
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
  return Math.round((regular * 1.5) / 10) * 10;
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
let unchanged = 0;
for (const service of services) {
  const id = service._id ?? service.id;
  const regular = Number(service.price);
  if (!Number.isFinite(regular) || regular <= 0) {
    console.log(`  ${id}: no usable price (${service.price ?? "missing"}) - skipped`);
    continue;
  }
  const premiumPrice = premiumPriceFor(regular);
  if (service.premiumPrice === premiumPrice) {
    unchanged += 1;
    continue;
  }
  console.log(`  ${id}: ${regular} -> ${premiumPrice} (was ${service.premiumPrice ?? "unset"})${dry ? " (dry)" : ""}`);
  if (!dry) {
    await db.collection("services").updateOne(
      { _id: id },
      { $set: { premiumPrice, updatedAt: Date.now() } },
    );
  }
  updated += 1;
}

const rows = await db
  .collection("services")
  .find({}, { projection: { price: 1, premiumPrice: 1 } })
  .toArray();
const oddEnding = rows.filter((row) => Number(row.premiumPrice) % 10 !== 0).length;
const wrong = rows.filter((row) => row.premiumPrice !== premiumPriceFor(Number(row.price))).length;
console.log(
  `${dry ? "would update" : "updated"}: ${updated} | unchanged: ${unchanged} | services: ${rows.length} | not ending in 0: ${oddEnding} | not 1.5x-rounded: ${wrong}`,
);
await client.close();
