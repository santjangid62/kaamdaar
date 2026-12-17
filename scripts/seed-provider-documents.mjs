/**
 * Adds dummy profile photos and KYC documents to every provider.
 *
 * Files live in scripts/provider-dummy-assets and are stored once in the
 * `uploads` collection; providers get /api/uploads/<id> URLs. Safe to re-run.
 *
 *   node scripts/seed-provider-documents.mjs
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

async function loadEnv() {
  const raw = await fs.readFile(path.join(root, ".env.local"), "utf8").catch(() => "");
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (!process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

await loadEnv();
const uri = process.env.MONGODB_URI?.trim();
if (!uri) {
  console.error("MONGODB_URI is missing in .env.local");
  process.exit(1);
}
let dbName = process.env.MONGODB_DB?.trim();
if (!dbName) {
  try { dbName = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, "https://")).pathname.replace(/^\//, "").split("?")[0] || "kaamdaar"; }
  catch { dbName = "kaamdaar"; }
}

const assets = {
  photoMan1: { id: "upl_seedphoto1", file: "photo-man-1.jpg", mime: "image/jpeg", name: "provider-photo-1.jpg" },
  photoWoman1: { id: "upl_seedphoto2", file: "photo-woman-1.jpg", mime: "image/jpeg", name: "provider-photo-2.jpg" },
  photoMan2: { id: "upl_seedphoto3", file: "photo-man-2.jpg", mime: "image/jpeg", name: "provider-photo-3.jpg" },
  aadhaar: { id: "upl_seeddoc1", file: "doc-aadhaar.jpg", mime: "image/jpeg", name: "dummy-aadhaar.jpg" },
  licence: { id: "upl_seeddoc2", file: "doc-licence.jpg", mime: "image/jpeg", name: "dummy-driving-licence.jpg" },
  police: { id: "upl_seeddoc3", file: "doc-police.jpg", mime: "image/jpeg", name: "dummy-police-verification.jpg" },
  address: { id: "upl_seeddoc4", file: "doc-address.jpg", mime: "image/jpeg", name: "dummy-address-proof.jpg" },
};

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
await client.connect();
const db = client.db(dbName);
const now = Date.now();

for (const asset of Object.values(assets)) {
  const bytes = await fs.readFile(path.join(here, "provider-dummy-assets", asset.file));
  if (bytes.length > 5 * 1024 * 1024) throw new Error(`${asset.file} is larger than 5 MB`);
  await db.collection("uploads").updateOne(
    { _id: asset.id },
    {
      $set: {
        id: asset.id,
        mime: asset.mime,
        name: asset.name,
        size: bytes.length,
        data: bytes.toString("base64"),
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
  console.log(`upload ready: ${asset.id} (${Math.round(bytes.length / 1024)} KB)`);
}

const providers = await db.collection("providers").find({}).project({ _id: 1, id: 1, name: 1 }).toArray();
const photos = [assets.photoMan1, assets.photoWoman1, assets.photoMan2].map((a) => `/api/uploads/${a.id}`);
let updated = 0;
for (let i = 0; i < providers.length; i++) {
  const p = providers[i];
  const key = String(p.id ?? p._id ?? "");
  // Keep a stable photo per provider; rotate through the three dummy photos.
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const filter = p._id !== undefined && p.id === undefined ? { _id: p._id } : { $or: [{ _id: key }, { id: key }] };
  const res = await db.collection("providers").updateOne(filter, {
    $set: {
      profilePhoto: photos[hash % photos.length],
      docAadhaar: `/api/uploads/${assets.aadhaar.id}`,
      docDrivingLicence: `/api/uploads/${assets.licence.id}`,
      docPoliceVerification: `/api/uploads/${assets.police.id}`,
      docAddressProof: `/api/uploads/${assets.address.id}`,
      updatedAt: now,
    },
  });
  updated += res.matchedCount;
}
console.log(`database: ${dbName} · providers updated: ${updated} / ${providers.length}`);
await client.close();
