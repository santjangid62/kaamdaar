/**
 * One-off data maintenance (safe to re-run):
 *  1. Adds a dummy UPI ID + QR image (stored in `uploads`) to every provider
 *     that does not have a UPI QR yet, so Admin/Provider/Customer surfaces can
 *     show it immediately.
 *  2. Backfills GST fields on legacy bookings and recomputes commission as 10%
 *     of the base price (before GST), without changing any booking total.
 *
 * Usage: node scripts/migrate-billing-qr.mjs
 */
import fs from "node:fs";
import { MongoClient } from "mongodb";
import { qrPng, upiPaymentUri } from "../src/lib/qr.ts";

function loadEnv(path = ".env.local") {
  const out = {};
  if (!fs.existsSync(path)) return out;
  for (const line of fs.readFileSync(path, "utf8").split(/\r?\n/)) {
    if (!line.includes("=") || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
  return out;
}

const env = loadEnv();
if (!env.MONGODB_URI) {
  console.error("MONGODB_URI is missing in .env.local");
  process.exit(1);
}
const money = (n) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
const client = new MongoClient(env.MONGODB_URI);
await client.connect();
const db = client.db(env.MONGODB_DB || "kaamdaar");

/* ── 1. provider dummy UPI QR ────────────────────────────────────── */
const providers = await db.collection("providers").find({}).toArray();
const uploads = db.collection("uploads");
let qrAdded = 0;
for (const provider of providers) {
  const digits = String(provider.phone ?? provider.id ?? "").replace(/\D/g, "");
  const last10 = digits.length > 10 ? digits.slice(-10) : digits;
  const upiId = String(provider.upiId ?? "").trim() || `${last10 || "9000000000"}@ybl`;
  const update = {};
  if (!String(provider.upiId ?? "").trim()) update.upiId = upiId;
  if (!String(provider.upiQrCode ?? "").trim()) {
    const png = qrPng(upiPaymentUri({ upiId, name: provider.name || "Kaamdaar Provider" }), 8, 4);
    const uploadId = `upl_qr_${String(provider.id).replace(/[^a-z0-9]/gi, "").slice(0, 24).toLowerCase()}`;
    await uploads.updateOne(
      { id: uploadId },
      {
        $set: {
          id: uploadId,
          mime: "image/png",
          name: `upi-qr-${provider.id}.png`,
          size: png.length,
          data: png.toString("base64"),
          purpose: "provider-upi-qr",
          createdAt: Date.now(),
        },
      },
      { upsert: true },
    );
    update.upiQrCode = `/api/uploads/${uploadId}`;
    qrAdded += 1;
  }
  if (Object.keys(update).length) {
    await db.collection("providers").updateOne({ id: provider.id }, { $set: update });
  }
}

/* ── 2. legacy booking GST + base-price commission ──────────────── */
const bookings = await db.collection("bookings").find({}).toArray();
let migrated = 0;
let commissionFixed = 0;
for (const b of bookings) {
  const patch = {};
  const hasBreakdown = typeof b.taxableAmount === "number" && typeof b.grandTotal === "number" && typeof b.totalGst === "number";
  if (!hasBreakdown) {
    const total = money(Number(b.grandTotal ?? b.amount ?? 0));
    if (total <= 0) continue;

    const taxable = money(total / 1.05);
    const totalGst = money(total - taxable);
    const cgst = money(totalGst / 2);
    // Old total was GST-inclusive: represent it as base (taxable) + GST.
    patch.subtotal = taxable;
    patch.discount = 0;
    patch.taxableAmount = taxable;
    patch.cgst = cgst;
    patch.sgst = money(totalGst - cgst);
    patch.totalGst = totalGst;
    patch.grandTotal = total;
    patch.amount = total;
    patch.gstRate = 5;
  }
  const base = Number(patch.taxableAmount ?? b.taxableAmount ?? b.subtotal ?? b.amount ?? 0);
  const expectedCommission = Math.round((Math.max(0, base) * 10) / 100);
  if (expectedCommission > 0 && Number(b.commission ?? 0) !== expectedCommission) {
    patch.commission = expectedCommission;
    commissionFixed += 1;
  }
  if (Object.keys(patch).length) {
    await db.collection("bookings").updateOne({ id: b.id }, { $set: patch });
    migrated += 1;
  }
}

console.log(JSON.stringify({ providers: providers.length, qrAdded, bookingsScanned: bookings.length, migrated, commissionFixed }));
await client.close();
