#!/usr/bin/env node
/**
 * Safe, resumable import for the reviewed India postal JSONL export.
 *
 * Default mode is DRY RUN. Production writes require both --apply and
 * --confirm-production. The script only upserts by stable postal id; it never
 * deletes, truncates, or replaces the collection.
 *
 * Usage:
 *   MONGODB_URI='...' MONGODB_DB=kaamdaar node scripts/import-postal-locations.mjs --file=/path/to/kaamdaar_postal_locations_mongodb.jsonl
 *   MONGODB_URI='...' MONGODB_DB=kaamdaar node scripts/import-postal-locations.mjs --file=/path/to/file.jsonl --apply --confirm-production
 */
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { MongoClient } from "mongodb";

const args = new Set(process.argv.slice(2));
const valueArg = (prefix) => process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
const file = valueArg("--file=");
const batchSize = Number(valueArg("--batch-size=") ?? 500);
const expectedCount = Number(valueArg("--expected-count=") ?? 165625);
const apply = args.has("--apply");
const confirmed = args.has("--confirm-production");

if (!file) throw new Error("Missing --file=/absolute/path/to/postal.jsonl");
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 2000) {
  throw new Error("--batch-size must be an integer between 1 and 2000");
}
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");
const uri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DB?.trim() ||
  decodeURIComponent(new URL(uri.replace(/^mongodb(\+srv)?:\/\//, "https://")).pathname.slice(1).split("?")[0]) ||
  "kaamdaar";
if (databaseName !== "kaamdaar") {
  throw new Error(`Refusing database '${databaseName}'. Set MONGODB_DB=kaamdaar explicitly.`);
}
if (apply && !confirmed) {
  throw new Error("Production write blocked: pass both --apply and --confirm-production");
}

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000, retryWrites: true });
const collectionName = "postalLocations";
let seen = 0;
let valid = 0;
let invalid = 0;
let inBounds = 0;
let pending = [];
const seenIds = new Set();
let upserted = 0;
let matched = 0;
let modified = 0;

function validate(doc, lineNumber) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new Error(`Line ${lineNumber}: expected a JSON object`);
  if (typeof doc.id !== "string" || !/^post_[a-f0-9]{20}$/.test(doc.id)) throw new Error(`Line ${lineNumber}: invalid stable id`);
  if (seenIds.has(doc.id)) throw new Error(`Line ${lineNumber}: duplicate id ${doc.id}`);
  seenIds.add(doc.id);
  if (typeof doc.pinCode !== "string" || !/^\d{6}$/.test(doc.pinCode)) throw new Error(`Line ${lineNumber}: invalid PIN code`);
  if (typeof doc.locality !== "string" || !doc.locality.trim()) throw new Error(`Line ${lineNumber}: locality missing`);
  const allowed = new Set(["in_bounds", "swapped", "missing", "outside_india"]);
  if (!allowed.has(doc.coordinateStatus)) throw new Error(`Line ${lineNumber}: invalid coordinateStatus`);
  if (doc.coordinateStatus === "in_bounds") {
    const lat = Number(doc.latitude);
    const lng = Number(doc.longitude);
    if (!Number.isFinite(lat) || lat < 6 || lat > 38 || !Number.isFinite(lng) || lng < 68 || lng > 98) {
      throw new Error(`Line ${lineNumber}: in_bounds coordinates outside India bounds`);
    }
    if (doc.location?.type !== "Point" || !Array.isArray(doc.location.coordinates) ||
        doc.location.coordinates.length !== 2 ||
        doc.location.coordinates[0] !== lng || doc.location.coordinates[1] !== lat) {
      throw new Error(`Line ${lineNumber}: GeoJSON must be [longitude, latitude]`);
    }
    inBounds++;
  } else if (doc.location) {
    throw new Error(`Line ${lineNumber}: suspicious/missing coordinates must not have GeoJSON location`);
  }
}

async function flush() {
  if (!pending.length) return;
  if (apply) {
    const result = await client.db(databaseName).collection(collectionName).bulkWrite(
      pending.map((doc) => ({
        updateOne: {
          filter: { _id: doc.id },
          update: { $set: { ...doc, id: doc.id } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    upserted += result.upsertedCount;
    matched += result.matchedCount;
    modified += result.modifiedCount;
  }
  pending = [];
}

try {
  await client.connect();
  const db = client.db(databaseName);
  const collection = db.collection(collectionName);
  const before = await collection.countDocuments();

  const input = createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of input) {
    if (!line.trim()) continue;
    seen++;
    let doc;
    try { doc = JSON.parse(line); } catch { throw new Error(`Line ${seen}: invalid JSON`); }
    try { validate(doc, seen); valid++; } catch (error) { invalid++; throw error; }
  }

  if (seen !== expectedCount) {
    throw new Error(`Expected ${expectedCount} records, read ${seen}. No further writes should be attempted until reviewed.`);
  }
  if (invalid) throw new Error(`Validation failed for ${invalid} records`);

  if (apply) {
    // Validation and expected-count checks complete before the first write.
    await collection.createIndex({ location: "2dsphere" }, { name: "location_2dsphere" });
    await collection.createIndex({ pinCode: 1 }, { name: "pinCode_1" });
    await collection.createIndex({ state: 1, district: 1 }, { name: "state_district_1" });
    const writeInput = createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
    for await (const line of writeInput) {
      if (!line.trim()) continue;
      pending.push(JSON.parse(line));
      if (pending.length >= batchSize) await flush();
    }
    await flush();
    const after = await collection.countDocuments();
    console.log(JSON.stringify({
      mode: "APPLIED",
      database: databaseName,
      collection: collectionName,
      sourceRecords: seen,
      validRecords: valid,
      geoJsonPoints: inBounds,
      beforeCount: before,
      upsertedCount: upserted,
      matchedCount: matched,
      modifiedCount: modified,
      afterCount: after,
      expectedMinimumCount: before + upserted,
      countVerified: after >= before + upserted,
    }, null, 2));
    if (after < before + upserted) process.exitCode = 2;
  } else {
    console.log(JSON.stringify({
      mode: "DRY_RUN_ONLY_NO_DATABASE_WRITES",
      database: databaseName,
      collection: collectionName,
      sourceRecords: seen,
      validRecords: valid,
      geoJsonPoints: inBounds,
      existingCollectionCount: before,
      batchSize,
      nextStep: "Re-run with --apply --confirm-production to write. No documents were changed by this run.",
    }, null, 2));
  }
} finally {
  await client.close();
}
