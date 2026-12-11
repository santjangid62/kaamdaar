/** Read-only check of provider tiers and premium prices in the URI database. */
import { promises as fs } from "node:fs";
import path from "node:path";

const uri = (await fs.readFile(path.join(process.cwd(), "atlas-uri.txt"), "utf8")).trim();
const { MongoClient } = await import("mongodb");
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
await client.connect();
const dbName = (() => {
  try {
    const probe = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, "https://"));
    const fromUri = decodeURIComponent(probe.pathname.replace(/^\//, "")).split("?")[0];
    if (fromUri) return fromUri;
  } catch {}
  return "kaamdaar";
})();
const db = client.db(dbName);
console.log(`database: ${dbName}`);

const tiers = await db.collection("providers").aggregate([{ $group: { _id: "$tier", n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray();
console.log("provider tiers:", tiers.map((t) => `${t._id ?? "none"}=${t.n}`).join(", "));

const dummies = await db.collection("providers").find({ _id: { $in: ["dummy-premium-royal", "dummy-premium-luxe", "dummy-regular-sunita", "dummy-regular-ramesh"] } }, { projection: { id: 1, name: 1, tier: 1, city: 1 } }).toArray();
for (const p of dummies) console.log(`  ${p._id} | ${p.tier} | ${p.name} | ${p.city}`);

const withPremium = await db.collection("services").countDocuments({ premiumPrice: { $exists: true } });
const svc = await db.collection("services").find({}, { projection: { id: 1, _id: 1, price: 1, premiumPrice: 1 } }).sort({ id: 1 }).toArray();
console.log(`services with premiumPrice: ${withPremium}/${svc.length}`);
for (const s of svc) console.log(`  ${s._id ?? s.id}: regular ${s.price ?? "-"} / premium ${s.premiumPrice ?? "-"}`);

await client.close();
