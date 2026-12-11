/**
 * Premium / Regular provider rollout.
 *
 * Adds the `premiumPrice` rate to services, sets a tier on every existing
 * provider (Regular by default), and upserts a few dummy Jaipur Pros so the
 * two-tier flow can be tested end to end.
 *
 *   node scripts/premium-tiers.mjs          # uses MONGODB_URI when set
 *   node scripts/premium-tiers.mjs --dry    # print the plan only
 *
 * Idempotent: existing rows are updated in place; wallets are only created
 * when missing, so an existing balance is never reset.
 */
import { promises as fs } from "node:fs";
import path from "node:path";

const args = new Set(process.argv.slice(2));
const dry = args.has("--dry");

async function loadEnv(file) {
  try {
    const text = await fs.readFile(file, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (!match) continue;
      const [, key, raw] = match;
      if (process.env[key]) continue;
      process.env[key] = raw.replace(/^["']|["']$/g, "");
    }
  } catch {
    /* no env file */
  }
}
// A local-only secret file (gitignored) wins over the dev env, so production
// credentials never sit in .env.local where a dev run would pick them up.
await loadEnv(path.join(process.cwd(), ".env.production.local"));
try {
  const uri = (await fs.readFile(path.join(process.cwd(), "atlas-uri.txt"), "utf8")).trim();
  if (uri && !process.env.MONGODB_URI?.trim()) process.env.MONGODB_URI = uri;
} catch {
  /* no Atlas URI file */
}
await loadEnv(path.join(process.cwd(), ".env.local"));
await loadEnv(path.join(process.cwd(), ".env"));

const CENTER = { lat: 26.9124, lng: 75.7873 };
const now = Date.now();

/** Branded Premium rates; Regular Pros keep the base catalogue price. */
const PREMIUM_PRICES = {
  // Production catalogue (cleaning services, covered by the Premium Pros below).
  // Premium is 1.5x the base rate, rounded to the nearest ₹10 and ending in 9.
  "clean-kitchen-basic": 519,
  "clean-kitchen-deep": 1199,
  "clean-chimney-filter": 449,
  "clean-bathroom-basic": 369,
  "clean-bathroom-deep": 749,
  "clean-toilet-sanitize": 299,
  "clean-home-1bhk": 1499,
  "clean-home-2bhk": 2249,
  "clean-sofa-5seat": 1049,
  // Legacy ids used by the local file store.
  "kitchen-cleaning": 699,
  "bathroom-cleaning": 499,
  "sweeping-mopping": 349,
  "utensils": 249,
  "laundry": 449,
  "fridge-cleaning": 549,
  "window-cleaning": 599,
  "hourly-bookings": 299,
};

/** Cleaning services in the production catalogue; dummy Pros serve these. */
const PROD_CLEANING = [
  "clean-kitchen-basic",
  "clean-kitchen-deep",
  "clean-bathroom-basic",
  "clean-bathroom-deep",
  "clean-toilet-sanitize",
  "clean-home-1bhk",
  "clean-home-2bhk",
  "clean-sofa-5seat",
];

const COMMON = PROD_CLEANING;

const DUMMIES = [
  {
    id: "dummy-premium-royal",
    name: "Royal Cut & Care Studio",
    phone: "+919000000901",
    tier: "premium",
    services: COMMON,
    lat: CENTER.lat + 0.004,
    lng: CENTER.lng + 0.003,
    rating: 4.8,
    jobs: 620,
    experience: 9,
    hourlyRate: 399,
  },
  {
    id: "dummy-premium-luxe",
    name: "Luxe Home Care (Premium)",
    phone: "+919000000902",
    tier: "premium",
    services: COMMON,
    lat: CENTER.lat - 0.005,
    lng: CENTER.lng + 0.006,
    rating: 4.7,
    jobs: 410,
    experience: 7,
    hourlyRate: 349,
  },
  {
    id: "dummy-regular-sunita",
    name: "Sunita Sharma",
    phone: "+919000000903",
    tier: "regular",
    services: COMMON,
    lat: CENTER.lat + 0.003,
    lng: CENTER.lng - 0.004,
    rating: 4.3,
    jobs: 180,
    experience: 3,
    hourlyRate: 169,
  },
  {
    id: "dummy-regular-ramesh",
    name: "Ramesh Yadav",
    phone: "+919000000904",
    tier: "regular",
    services: COMMON,
    lat: CENTER.lat - 0.004,
    lng: CENTER.lng - 0.003,
    rating: 4.1,
    jobs: 140,
    experience: 2,
    hourlyRate: 149,
  },
];

function providerDoc(d) {
  return {
    ...d,
    city: "Jaipur",
    verified: true,
    policeVerified: d.tier === "premium",
    kycStatus: "Verified",
    status: "Online",
    availabilityStatus: "available",
    availabilityUpdatedAt: now,
    locationUpdatedAt: now,
    location: { type: "Point", coordinates: [d.lng, d.lat] },
    reviewCount: Math.round(d.jobs / 4),
    reviews: [],
  };
}

async function runMongo(uri) {
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
  await client.connect();
  // The database named in the URI is the target; MONGODB_DB is only a fallback
  // because .env.local keeps the file-store placeholder "kaamdaar_local".
  const dbName = (() => {
    try {
      const probe = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, "https://"));
      const fromUri = decodeURIComponent(probe.pathname.replace(/^\//, "")).split("?")[0];
      if (fromUri) return fromUri;
    } catch {
      /* fall through */
    }
    const envDb = process.env.MONGODB_DB?.trim();
    return envDb && envDb !== "kaamdaar_local" ? envDb : "kaamdaar";
  })();
  console.log(`database: ${dbName}`);
  const db = client.db(dbName);

  const providers = await db.collection("providers").find({}).toArray();
  const untiered = providers.filter((p) => p.tier !== "premium" && p.tier !== "regular");
  console.log(`providers: ${providers.length}, without tier: ${untiered.length}`);

  if (!dry) {
    if (untiered.length) {
      await db.collection("providers").updateMany(
        { _id: { $in: untiered.map((p) => p._id) } },
        { $set: { tier: "regular", updatedAt: now } },
      );
    }
    for (const d of DUMMIES) {
      const doc = providerDoc(d);
      const { id, ...fields } = doc;
      await db.collection("providers").updateOne(
        { _id: id },
        { $set: { ...fields, id, updatedAt: now }, $setOnInsert: { createdAt: now } },
        { upsert: true },
      );
      await db.collection("wallets").updateOne(
        { _id: id },
        {
          $set: { providerId: id, updatedAt: now },
          $setOnInsert: { id, balance: 500, createdAt: now },
        },
        { upsert: true },
      );
    }
    let priced = 0;
    for (const [serviceId, premiumPrice] of Object.entries(PREMIUM_PRICES)) {
      const res = await db.collection("services").updateOne(
        { _id: serviceId },
        { $set: { premiumPrice, updatedAt: now } },
      );
      if (res.matchedCount) priced += 1;
    }
    console.log(`premium prices: ${priced} services matched`);
  }

  console.log(`dummy providers: ${DUMMIES.map((d) => `${d.id} (${d.tier})`).join(", ")}`);
  console.log(`premium prices: ${Object.keys(PREMIUM_PRICES).length} service ids in plan`);
  await client.close();
  return "mongodb";
}

async function runFile() {
  const dir = process.env.KAAMDAAR_DATA_DIR || path.join(process.cwd(), ".data");
  const file = path.join(dir, "db.json");
  let store;
  try {
    store = JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    store = {};
  }
  store.providers ??= {};
  store.wallets ??= {};
  store.services ??= {};
  const providers = Object.values(store.providers);

  for (const p of providers) {
    if (p.tier !== "premium" && p.tier !== "regular") p.tier = "regular";
  }
  for (const d of DUMMIES) {
    store.providers[d.id] = { ...(store.providers[d.id] ?? {}), ...providerDoc(d), id: d.id };
    store.wallets[d.id] = store.wallets[d.id] ?? { id: d.id, providerId: d.id, balance: 500, updatedAt: now };
  }
  for (const [serviceId, premiumPrice] of Object.entries(PREMIUM_PRICES)) {
    if (store.services[serviceId]) store.services[serviceId].premiumPrice = premiumPrice;
  }

  if (!dry) {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, JSON.stringify(store, null, 2), "utf8");
  }
  console.log(`providers: ${providers.length}, dummy providers: ${DUMMIES.length}, premium prices: ${Object.keys(PREMIUM_PRICES).length} service ids in plan`);
  return "file";
}

const engine = process.env.MONGODB_URI?.trim() ? await runMongo(process.env.MONGODB_URI.trim()) : await runFile();
console.log(`${dry ? "dry run" : "applied"} on ${engine}`);
