#!/usr/bin/env node
/**
 * Additive, resumable provider H3 backfill.
 *
 * Default: dry-run only. Pass --apply to write derived H3 fields and create
 * the supporting index. Existing latitude/longitude and all other fields
 * are left untouched. Safe to rerun; already-current rows are skipped.
 */
import { MongoClient } from "mongodb";
import { latLngToCell } from "h3-js";

const uri = process.env.MONGODB_URI?.trim();
if (!uri) {
  console.error("MONGODB_URI is required. No database connection was attempted.");
  process.exit(1);
}

function resolveDatabaseName(connectionString) {
  if (process.env.MONGODB_DB?.trim()) return process.env.MONGODB_DB.trim();
  const parsed = new URL(connectionString.replace(/^mongodb(\\+srv)?:\\/\\//, "https://"));
  return decodeURIComponent(parsed.pathname.replace(/^\\//, "").split("?")[0]) || "kaamdaar";
}

const apply = process.argv.includes("--apply");
const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
const limit = limitArg ? Math.max(1, Number(limitArg.split("=")[1]) || 1) : Infinity;
const resolution = 8;
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 2 });

try {
  await client.connect();
  const dbName = resolveDatabaseName(uri);
  const collection = client.db(dbName).collection("providers");
  let scanned = 0;
  let eligible = 0;
  let alreadyCurrent = 0;
  let invalid = 0;
  let updated = 0;
  let batch = [];

  const flush = async () => {
    if (!batch.length) return;
    if (apply) {
      const result = await collection.bulkWrite(batch, { ordered: false });
      updated += result.modifiedCount;
    }
    batch = [];
  };

  const cursor = collection.find(
    {},
    { projection: { _id: 1, lat: 1, lng: 1, h3Cell: 1, h3Resolution: 1 } },
  ).sort({ _id: 1 });

  for await (const provider of cursor) {
    if (scanned >= limit) break;
    scanned += 1;
    const lat = Number(provider.lat);
    const lng = Number(provider.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lng) || lng < -180 || lng > 180) {
      invalid += 1;
      continue;
    }
    const cell = latLngToCell(lat, lng, resolution);
    if (provider.h3Cell === cell && provider.h3Resolution === resolution) {
      alreadyCurrent += 1;
      continue;
    }
    eligible += 1;
    batch.push({
      updateOne: {
        filter: { _id: provider._id },
        update: { $set: { h3Cell: cell, h3Resolution: resolution } },
      },
    });
    if (batch.length >= 200) await flush();
  }
  await flush();

  if (apply) {
    await collection.createIndex({ h3Cell: 1 }, { name: "providers_h3Cell_1", sparse: true });
  }

  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    database: dbName,
    resolution,
    scanned,
    eligibleForBackfill: eligible,
    alreadyCurrent,
    invalidCoordinates: invalid,
    updated,
    indexCreated: apply,
    note: apply
      ? "Only h3Cell and h3Resolution were written; provider coordinates and business data were not modified."
      : "No database writes were performed. Rerun with --apply to write derived H3 fields and create the index.",
  }, null, 2));
} catch (error) {
  console.error("Provider H3 backfill failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await client.close();
}
