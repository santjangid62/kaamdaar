/**
 * Kaamdaar server-side database.
 *
 * One repository API, two storage engines:
 *  - MongoDB (Atlas) whenever `MONGODB_URI` is set. This is what production
 *    runs on: profiles, customers, bookings and settings survive restarts,
 *    redeploys and cold starts. One Mongo collection per logical collection.
 *  - A file-backed JSON store (`.data/db.json`) when `MONGODB_URI` is absent,
 *    so `npm run dev` still works offline without a cluster.
 *
 * Everything a route needs is exported here — all/get/find/findOne/insert/
 * patch/upsert/remove/count/resetCollection plus ready() — so routes and the
 * admin panel never learn which engine is behind them.
 *
 * Collections & documents are described in DB_DESIGN.md at the repo root.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { MongoClient, type Db, type Document } from "mongodb";

export type Collection =
  | "users"
  | "addresses"
  | "bookings"
  | "providers"
  | "services"
  | "categories"
  | "subcategories"
  | "reviews"
  | "complaints"
  | "banners"
  | "faqs"
  | "pages"
  | "campaigns"
  | "notifications"
  | "payouts"
  | "wallets"
  | "walletTxns"
  | "walletTopups"
  | "providerPayments"
  | "loginOtps"
  | "deviceSessions"
  | "idempotencyKeys"
  | "adminUsers"
  | "adminPushTokens"
  | "auditLogs"
  | "settings"
  | "uploads"
  | "postalLocations"
  | "coupons"
  | "couponAds"
  | "serviceAreas"
  | "invoiceCounters";

export const COLLECTIONS: Collection[] = [
  "users", "addresses", "bookings", "providers", "services", "categories", "subcategories",
  "reviews", "complaints", "banners", "faqs", "pages", "campaigns", "notifications",
  "payouts", "wallets", "walletTxns", "walletTopups", "providerPayments", "loginOtps", "deviceSessions", "idempotencyKeys", "adminUsers", "adminPushTokens", "auditLogs", "settings", "uploads",
  "coupons", "couponAds", "serviceAreas", "invoiceCounters",
];

export type Store = Partial<Record<Collection, Record<string, Doc>>> & { seeded?: boolean };
export type Doc = Record<string, unknown> & { id: string };

function cleanEnv(value: string | undefined): string {
  const trimmed = (value ?? "").trim();
  // Netlify/Atlas env vars are sometimes pasted with surrounding quotes, which
  // makes MongoClient reject the string as an invalid scheme. Strip them.
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

const MONGODB_URI = cleanEnv(process.env.MONGODB_URI);
const MONGODB_DB_ENV = cleanEnv(process.env.MONGODB_DB);

/** Database name: MONGODB_DB wins, else the path in the URI (`…/kaamdaar`), else "kaamdaar". */
function databaseName(uri: string): string {
  if (MONGODB_DB_ENV) return MONGODB_DB_ENV;
  try {
    const probe = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, "https://"));
    const name = decodeURIComponent(probe.pathname.replace(/^\//, "")).split("?")[0];
    return name || "kaamdaar";
  } catch {
    return "kaamdaar";
  }
}

const MONGODB_DB = MONGODB_URI ? databaseName(MONGODB_URI) : "kaamdaar";
const META_COLLECTION = "meta";

/** Settings the site cannot render sensibly without (seeding guard). */
const REQUIRED_SITE_SETTINGS = [
  "site_name",
  "site_tagline",
  "site_description",
  "brand_navy",
  "brand_blue",
  "brand_orange",
  "brand_background",
  "home_hero_title_en",
  "home_hero_subtitle_en",
  "home_hero_title_hi",
  "home_hero_subtitle_hi",
];

function err(message: string, cause?: unknown): never {
  throw new Error(`[db] ${message}`, { cause });
}

export function uid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rand}`;
}

/** True when this process talks to MongoDB (production). */
export function usingMongo(): boolean {
  return Boolean(MONGODB_URI);
}

/* ── MongoDB engine ─────────────────────────────────────────────── */

/**
 * Serverless instances are reused, so the client promise is cached on
 * globalThis: one connection pool per lambda/instance instead of one per
 * request. A failed connect is dropped so the next request retries.
 */
type MongoGlobal = { kaamdaarMongo?: Promise<MongoClient> };
const mongoGlobal = globalThis as unknown as MongoGlobal;

function mongoClient(): Promise<MongoClient> {
  if (!mongoGlobal.kaamdaarMongo) {
    mongoGlobal.kaamdaarMongo = new MongoClient(MONGODB_URI, {
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 10,
      retryWrites: true,
    })
      .connect()
      .catch((e) => {
        mongoGlobal.kaamdaarMongo = undefined;
        throw new Error("[db] MongoDB connect failed — check MONGODB_URI and Atlas Network Access", { cause: e });
      });
  }
  return mongoGlobal.kaamdaarMongo;
}

async function mongoDb(): Promise<Db> {
  return (await mongoClient()).db(MONGODB_DB);
}

/** Mongo keeps the document id in `_id`; the app contract uses `id`. */
function stripId<T>(doc: Document | null): T | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  void _id;
  return rest as T;
}

/** Documents live under `_id = id`, with the same fields the file store has. */
function withId<T extends Record<string, unknown>>(doc: T, id: string, createdAt: number, updatedAt: number): Document {
  return { ...doc, _id: id, id, createdAt, updatedAt };
}

const mongoEngine = {
  async all<T = Doc>(col: Collection): Promise<T[]> {
    const docs = await (await mongoDb()).collection(col).find({}).toArray();
    return docs.map((d) => stripId<T>(d) as T);
  },

  async get<T = Doc>(col: Collection, id: string): Promise<T | null> {
    const collection = (await mongoDb()).collection(col);
    // Support legacy/imported rows whose Mongo _id is an ObjectId but whose
    // application-level id field is the stable string identifier.
    const doc = await collection.findOne({ $or: [{ _id: id }, { id }] } as Document);
    return stripId<T>(doc);
  },

  async insert<T extends Record<string, unknown>>(col: Collection, doc: T): Promise<T & { id: string }> {
    const id = typeof doc.id === "string" && doc.id ? doc.id : uid(col.slice(0, 3));
    const now = Date.now();
    const raw = withId(doc, id, now, now);
    try {
      await (await mongoDb()).collection(col).insertOne(raw);
    } catch (e) {
      if ((e as { code?: number }).code === 11000) err(`duplicate id ${id} in ${col}`);
      throw e;
    }
    return stripId<T & { id: string }>(raw) as T & { id: string };
  },

  async patch<T = Doc>(col: Collection, id: string, changes: Record<string, unknown>): Promise<T | null> {
    const { id: _ignored, createdAt: _created, _id: _mongoId, ...safe } = changes as Record<string, unknown>;
    void _ignored; void _created; void _mongoId;
    const collection = (await mongoDb()).collection(col);
    const update = { $set: { ...safe, updatedAt: Date.now() } };
    const options = { returnDocument: "after" as const, includeResultMetadata: false };
    const res = await collection.findOneAndUpdate(
      { $or: [{ _id: id }, { id }] } as never,
      update,
      options,
    );
    return stripId<T>(res as Document | null);
  },

  async upsert<T extends Record<string, unknown>>(col: Collection, id: string, doc: T): Promise<T & { id: string }> {
    const now = Date.now();
    const { createdAt: _created, ...fields } = doc;
    void _created;
    const saved = await (await mongoDb()).collection(col).findOneAndUpdate(
      { _id: id } as never,
      { $set: { ...fields, id, updatedAt: now }, $setOnInsert: { createdAt: now } },
      { upsert: true, returnDocument: "after" as const, includeResultMetadata: false },
    );
    return stripId<T & { id: string }>(saved as Document | null) ?? ({ ...doc, id } as T & { id: string });
  },

  async remove(col: Collection, id: string): Promise<boolean> {
    const collection = (await mongoDb()).collection(col);
    // Current rows use _id=id; imported/legacy rows may have an ObjectId _id
    // and keep the stable application identifier in the separate id field.
    const byMongoId = await collection.deleteOne({ _id: id } as Document);
    if (byMongoId.deletedCount > 0) return true;
    const byApplicationId = await collection.deleteOne({ id } as Document);
    return byApplicationId.deletedCount > 0;
  },

  async count(col: Collection): Promise<number> {
    return (await mongoDb()).collection(col).countDocuments();
  },

  async reset(col: Collection): Promise<void> {
    await (await mongoDb()).collection(col).deleteMany({});
  },

  async seed(): Promise<void> {
    const db = await mongoDb();
    const meta = db.collection(META_COLLECTION);
    const flag = await meta.findOne({ _id: "seeded" } as Document);
    // The seed marker means the initial seed has completed. Never infer that
    // an intentionally emptied collection is missing: Admin must be able to
    // delete every category/service without the next API request restoring it.
    if (flag) return;

    await import("./seed");
    if (seeders.length === 0) return;

    // Load every collection into the same Store shape the seeders understand.
    const store: Store = {};
    for (const col of COLLECTIONS) {
      const docs = await db.collection(col).find({}).toArray();
      const map: Record<string, Doc> = {};
      for (const d of docs) {
        const doc = stripId<Doc>(d);
        if (doc) map[doc.id ?? String(d._id)] = doc;
      }
      store[col] = map;
    }

    let next: Store = { ...store, seeded: true };
    for (const fn of seeders) next = await fn(next);

    for (const col of COLLECTIONS) {
      const docs = Object.values(next[col] ?? {});
      if (docs.length === 0) continue;
      const ops = docs.map((d) => {
        const { id, ...fields } = d;
        const key = id ?? uid(col.slice(0, 3));
        return {
          updateOne: {
            filter: { _id: key } as Document,
            update: { $set: { ...fields, id: key } } as Document,
            upsert: true,
          },
        };
      });
      await db.collection(col).bulkWrite(ops, { ordered: false });
    }

    await meta.updateOne(
      { _id: "seeded" } as Document,
      { $set: { at: Date.now() } },
      { upsert: true },
    );
  },
};

/* ── file engine (offline dev) ──────────────────────────────────── */

/**
 * Local/self-hosted runs keep the data file in the repo (.data/db.json).
 * Without MONGODB_URI on a serverless host there is no writable disk, so
 * writes go to /tmp: the app works, but that file is per-instance and does
 * not survive a cold start — set MONGODB_URI in production.
 */
// KAAMDAAR_DATA_DIR lets tests use their own folder, so parallel test files
// never reset each other's store.
const DATA_DIR = process.env.KAAMDAAR_DATA_DIR || (process.env.VERCEL
  ? path.join("/tmp", "kaamdaar-data")
  : path.join(process.cwd(), ".data"));
const DB_FILE = path.join(DATA_DIR, "db.json");

async function readStore(): Promise<Store> {
  try {
    const raw = await fs.readFile(DB_FILE, "utf8");
    return JSON.parse(raw) as Store;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    return err("could not parse .data/db.json — delete the file to re-seed", e);
  }
}

/** Writes are chained so two concurrent requests never interleave partial files. */
let queue: Promise<void> = Promise.resolve();
// Isolated lock: device-session critical sections call writeStore(), which
// itself chains work on the general queue.
let deviceSessionQueue: Promise<void> = Promise.resolve();
/**
 * Replace the data file in one step, so a concurrent read never parses a
 * half-written file. On Windows the destination can be held open for a moment
 * by OneDrive/antivirus, which answers EPERM/EACCES/EBUSY to rename — retry,
 * and as a last resort write through rather than failing the request.
 */
async function replaceFile(tmp: string, target: string): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.rename(tmp, target);
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") throw e;
      await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
    }
  }
  const payload = await fs.readFile(tmp, "utf8");
  await fs.writeFile(target, payload, "utf8");
  await fs.rm(tmp, { force: true });
}

async function writeStoreNow(store: Store): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
  await replaceFile(tmp, DB_FILE);
}

async function writeStore(store: Store): Promise<void> {
  queue = queue.then(() => writeStoreNow(store), () => writeStoreNow(store));
  await queue;
}

const fileEngine = {
  async all<T = Doc>(col: Collection): Promise<T[]> {
    const store = await readStore();
    return Object.values(store[col] ?? {}) as T[];
  },

  async get<T = Doc>(col: Collection, id: string): Promise<T | null> {
    const store = await readStore();
    return ((store[col] ?? {})[id] as T) ?? null;
  },

  async insert<T extends Record<string, unknown>>(col: Collection, doc: T): Promise<T & { id: string }> {
    const store = await readStore();
    const list = (store[col] ??= {});
    const id = typeof doc.id === "string" && doc.id ? doc.id : uid(col.slice(0, 3));
    if (list[id]) err(`duplicate id ${id} in ${col}`);
    const now = Date.now();
    const created = { ...doc, id, createdAt: now, updatedAt: now } as T & { id: string };
    list[id] = created as Doc;
    await writeStore(store);
    return created;
  },

  async patch<T = Doc>(col: Collection, id: string, changes: Record<string, unknown>): Promise<T | null> {
    const store = await readStore();
    const list = (store[col] ??= {});
    const current = list[id];
    if (!current) return null;
    const next = { ...current, ...changes, id, updatedAt: Date.now() };
    list[id] = next;
    await writeStore(store);
    return next as T;
  },

  async upsert<T extends Record<string, unknown>>(col: Collection, id: string, doc: T): Promise<T & { id: string }> {
    const store = await readStore();
    const list = (store[col] ??= {});
    const now = Date.now();
    const existing = list[id];
    const next = { ...(existing ?? {}), ...doc, id, createdAt: existing?.createdAt ?? now, updatedAt: now };
    list[id] = next as Doc;
    await writeStore(store);
    return next as T & { id: string };
  },

  async remove(col: Collection, id: string): Promise<boolean> {
    const store = await readStore();
    const list = store[col];
    if (!list || !list[id]) return false;
    delete list[id];
    await writeStore(store);
    return true;
  },

  async count(col: Collection): Promise<number> {
    const store = await readStore();
    return Object.keys(store[col] ?? {}).length;
  },

  async reset(col: Collection): Promise<void> {
    const store = await readStore();
    store[col] = {};
    await writeStore(store);
  },

  async seed(): Promise<void> {
    const store = await readStore();
    const hasSiteSettings = REQUIRED_SITE_SETTINGS.every((id) => Boolean(store.settings?.[id]));
    const hasCatalogueVersion = Boolean(store.settings?.catalog_schema_version);
    // Seeders are idempotent. The flag alone is not enough: an older data file
    // can predate a collection (e.g. `services`), so run them again until the
    // core collections exist. An existing-but-empty collection is left alone —
    // that is the Admin panel's own state, not a missing seed.
    if (store.seeded && store.services && hasSiteSettings && hasCatalogueVersion && store.adminUsers) return;
    // dynamic import: registering side effects must run after this module is
    // fully evaluated (the seeder module imports `registerSeeder` from here)
    await import("./seed");
    let next: Store = { ...store, seeded: true };
    for (const fn of seeders) next = await fn(next);
    await writeStore(next);
  },
};

/* ── repository API ─────────────────────────────────────────────── */

type Engine = typeof fileEngine;
const engine: Engine = MONGODB_URI ? (mongoEngine as Engine) : fileEngine;

export async function all<T = Doc>(col: Collection): Promise<T[]> {
  return engine.all<T>(col);
}

export async function get<T = Doc>(col: Collection, id: string): Promise<T | null> {
  return engine.get<T>(col, id);
}

export async function find<T = Doc>(
  col: Collection,
  pred: (doc: T) => boolean,
): Promise<T[]> {
  return (await all<T>(col)).filter(pred);
}

export async function findOne<T = Doc>(
  col: Collection,
  pred: (doc: T) => boolean,
): Promise<T | null> {
  return (await all<T>(col)).find(pred) ?? null;
}

/**
 * Query-pushed listing: Mongo filters at the database with indexes, while the
 * local file engine uses the fallback predicate. Keeps both engines identical.
 */
export async function listWhere<T = Doc>(
  col: Collection,
  mongoFilter: Document,
  predicate: (doc: T) => boolean,
): Promise<T[]> {
  if (MONGODB_URI) {
    const docs = await (await mongoDb()).collection(col).find(mongoFilter as never).toArray();
    return docs.map((d) => stripId<T>(d) as T);
  }
  return (await all<T>(col)).filter(predicate);
}

/** Insert a new document; `id` and timestamps are assigned here. */
export async function insert<T extends Record<string, unknown>>(
  col: Collection,
  doc: T,
): Promise<T & { id: string }> {
  return engine.insert<T>(col, doc);
}

/** Partial update; returns the merged document or null when missing. */
export async function patch<T = Doc>(
  col: Collection,
  id: string,
  changes: Record<string, unknown>,
): Promise<T | null> {
  return engine.patch<T>(col, id, changes);
}

/** Atomically consume the single permitted edit for a review. */
export async function claimReviewEdit(
  id: string,
  changes: Record<string, unknown>,
): Promise<Record<string, unknown> | null> {
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("reviews");
    const filter = {
      $and: [
        { $or: [{ _id: id }, { id }] },
        { $or: [{ editCount: { $lt: 1 } }, { editCount: { $exists: false } }] },
      ],
    } as Document;
    const updated = await collection.findOneAndUpdate(
      filter,
      { $set: { ...changes, editCount: 1, updatedAt: Date.now() } },
      { returnDocument: "after", includeResultMetadata: false },
    );
    return stripId<Record<string, unknown>>(updated as Document | null);
  }
  let result: Record<string, unknown> | null = null;
  const run = async () => {
    const store = await readStore();
    const current = store.reviews?.[id];
    if (!current || Number(current.editCount ?? 0) >= 1) return;
    const next = { ...current, ...changes, editCount: 1, updatedAt: Date.now() } as Doc;
    store.reviews ??= {};
    store.reviews[id] = next;
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${process.pid}.review-edit.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
    await replaceFile(tmp, DB_FILE);
    result = next;
  };
  queue = queue.then(run, run);
  await queue;
  return result;
}

/** Atomically claim one due scheduled booking so overlapping cron invocations cannot dispatch it twice. */
export async function claimScheduledBooking(
  id: string,
  expectedAssignmentAt: number,
  expectedScheduledAt: number,
  changes: Record<string, unknown>,
): Promise<boolean> {
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("bookings");
    const filter = {
      status: "scheduled",
      providerId: "",
      $and: [
        { $or: [
          { scheduledAssignmentStatus: "waiting" },
          { scheduledAssignmentStatus: { $exists: false } },
        ] },
        { $or: [
          { scheduledAssignmentAt: expectedAssignmentAt },
          { scheduledAssignmentAt: { $exists: false }, scheduledAt: expectedScheduledAt },
        ] },
        { scheduledAt: expectedScheduledAt },
        { $or: [{ _id: id }, { id }] },
      ],
    } as Document;
    const claimed = await collection.findOneAndUpdate(
      filter as never,
      { $set: { ...changes, scheduledAssignmentStatus: "searching", updatedAt: Date.now() } },
      { returnDocument: "after", includeResultMetadata: false },
    );
    return Boolean(claimed);
  }
  let claimed = false;
  const run = async () => {
    const store = await readStore();
    const current = store.bookings?.[id] as (Doc & {
      status?: string; providerId?: string; scheduledAssignmentStatus?: string;
    }) | undefined;
    const currentAssignmentAt = Number(current?.scheduledAssignmentAt ??
      (Number(current?.scheduledAt ?? 0) - 5 * 60 * 60_000));
    if (!current || current.status !== "scheduled" || (current.providerId ?? "") !== "" ||
        Number(current.scheduledAt ?? 0) !== expectedScheduledAt ||
        currentAssignmentAt !== expectedAssignmentAt ||
        !["waiting", undefined].includes(current.scheduledAssignmentStatus)) return;
    store.bookings ??= {};
    store.bookings[id] = {
      ...current, ...changes, scheduledAssignmentStatus: "searching", updatedAt: Date.now(),
    };
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${process.pid}.scheduled-claim.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
    await replaceFile(tmp, DB_FILE);
    claimed = true;
  };
  queue = queue.then(run, run);
  await queue;
  return claimed;
}

/** Atomically advance one provider offer only if the observed offer window is still current. */
export async function claimDispatchAdvance(
  id: string,
  expectedOfferExpiresAt: number,
  changes: Record<string, unknown>,
): Promise<boolean> {
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("bookings");
    const filter = { status: "dispatched", providerId: "", offerExpiresAt: expectedOfferExpiresAt } as Document;
    const update = { $set: { ...changes, updatedAt: Date.now() } };
    const options = { returnDocument: "after" as const, includeResultMetadata: false };
    const claimed = await collection.findOneAndUpdate({ ...filter, _id: id } as never, update, options)
      ?? await collection.findOneAndUpdate({ ...filter, id } as never, update, options);
    return Boolean(claimed);
  }
  let claimed = false;
  const run = async () => {
    const store = await readStore();
    const current = store.bookings?.[id] as (Doc & { status?: string; providerId?: string; offerExpiresAt?: number }) | undefined;
    if (!current || current.status !== "dispatched" || (current.providerId ?? "") !== "" || current.offerExpiresAt !== expectedOfferExpiresAt) return;
    store.bookings ??= {};
    store.bookings[id] = { ...current, ...changes, updatedAt: Date.now() };
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${process.pid}.dispatch-advance.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
    await replaceFile(tmp, DB_FILE);
    claimed = true;
  };
  queue = queue.then(run, run);
  await queue;
  return claimed;
}

/**
 * Atomically update one booking only when its status and assigned provider
 * still match what the caller observed. Used by the no-show sweep so two
 * overlapping cron runs cannot cancel or reassign the same job twice.
 */
export async function claimBookingState(
  id: string,
  expected: { status: string[]; providerId?: string },
  changes: Record<string, unknown>,
): Promise<boolean> {
  const update = { ...changes, updatedAt: Date.now() };
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("bookings");
    const filter: Document = { status: { $in: expected.status }, $or: [{ _id: id }, { id }] };
    if (expected.providerId !== undefined) filter.providerId = expected.providerId;
    const claimed = await collection.findOneAndUpdate(
      filter as never,
      { $set: update },
      { returnDocument: "after", includeResultMetadata: false },
    );
    return Boolean(claimed);
  }
  let claimed = false;
  const run = async () => {
    const store = await readStore();
    const current = store.bookings?.[id] as (Doc & { status?: string; providerId?: string }) | undefined;
    if (!current || !expected.status.includes(String(current.status ?? ""))) return;
    if (expected.providerId !== undefined && (current.providerId ?? "") !== expected.providerId) return;
    store.bookings ??= {};
    store.bookings[id] = { ...current, ...update };
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${process.pid}.booking-claim.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
    await replaceFile(tmp, DB_FILE);
    claimed = true;
  };
  queue = queue.then(run, run);
  await queue;
  return claimed;
}

/**
 * Atomically claim the single active device slot for one account+role.
 * Mongo's unique _id arbitrates concurrent first logins; the file engine
 * serializes the read/compare/write for local development.
 */
export async function claimDeviceSession<T extends Record<string, unknown>>(
  id: string,
  doc: T & { deviceId: string },
): Promise<{ claimed: boolean; session: (T & { id: string }) | null }> {
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<{
      [key: string]: unknown;
      _id: string;
      id: string;
      deviceId: string;
    }>("deviceSessions");
    const now = Date.now();
    const record = { ...doc, _id: id, id, createdAt: now, updatedAt: now };
    try {
      await collection.insertOne(record);
      return { claimed: true, session: stripId<T & { id: string }>(record) };
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const current = await collection.findOne({ _id: id });
      if (!current) throw error;
      // A reinstall or cleared app data creates a new installation ID on the same phone.
      // A freshly verified Firebase UID is the account owner, so allow that identity
      // to reclaim its single-device slot while still keeping only one active session.
      const sameDevice = current.deviceId === doc.deviceId;
      // The request reaches this function only after Firebase OTP verification
      // and account lookup by the verified phone. Legacy sessions may not have
      // a UID (or may have an older UID), so use the verified account identity
      // to recover the one slot for this same account after reinstall/data reset.
      const sameVerifiedAccount =
        current.accountId === doc.accountId &&
        current.role === doc.role &&
        current.phone === doc.phone;
      const inactive = Boolean(current.revokedAt) || Number(current.expiresAt) <= now;
      if (!sameDevice && !sameVerifiedAccount && !inactive) {
        return { claimed: false, session: stripId<T & { id: string }>(current) };
      }
      // Compare-and-set against the session version we just read. Do not filter
      // by deviceId here: a legitimate reinstall necessarily has a new ID.
      const filter: Document = { _id: id, sessionId: current.sessionId };
      if (!sameDevice && !sameVerifiedAccount) {
        filter.$or = [{ revokedAt: { $ne: null } }, { expiresAt: { $lte: now } }];
      }
      const updated = await collection.findOneAndUpdate(
        filter,
        { $set: { ...doc, id, updatedAt: now } },
        { returnDocument: "after", includeResultMetadata: false },
      );
      return { claimed: Boolean(updated), session: stripId<T & { id: string }>(updated ?? current) };
    }
  }

  let result: { claimed: boolean; session: (T & { id: string }) | null } = { claimed: false, session: null };
  const run = async () => {
    const store = await readStore();
    store.deviceSessions ??= {};
    const current = store.deviceSessions[id] as (Doc & { deviceId?: string }) | undefined;
    if (current && current.deviceId !== doc.deviceId && current.uid !== doc.uid && !current.revokedAt && Number(current.expiresAt) > Date.now()) {
      result = { claimed: false, session: current as T & { id: string } };
      return;
    }
    const now = Date.now();
    const next = { ...(current ?? {}), ...doc, id, createdAt: current?.createdAt ?? now, updatedAt: now } as Doc;
    store.deviceSessions[id] = next;
    await writeStore(store);
    result = { claimed: true, session: next as T & { id: string } };
  };
  deviceSessionQueue = deviceSessionQueue.then(run, run);
  await deviceSessionQueue;
  return result;
}

/** Consume a short-lived pairing code exactly once. */
export async function consumeDevicePairingCode<T = Doc>(hash: string, now: number): Promise<T | null> {
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("deviceSessions");
    const consumed = await collection.findOneAndUpdate(
      { pairingCodeHash: hash, pairingExpiresAt: { $gt: now }, expiresAt: { $gt: now }, revokedAt: null },
      { $unset: { pairingCodeHash: "", pairingExpiresAt: "" }, $set: { lastSeenAt: now, updatedAt: now } },
      { returnDocument: "after", includeResultMetadata: false },
    );
    return stripId<T>(consumed);
  }
  let result: T | null = null;
  const run = async () => {
    const store = await readStore();
    const rows = store.deviceSessions ?? {};
    const entry = Object.entries(rows).find(([, value]) =>
      value.pairingCodeHash === hash && Number(value.pairingExpiresAt) > now &&
      Number(value.expiresAt) > now && !value.revokedAt,
    );
    if (!entry) return;
    const [id, current] = entry;
    const next = { ...current, lastSeenAt: now, updatedAt: now } as Doc;
    delete next.pairingCodeHash;
    delete next.pairingExpiresAt;
    rows[id] = next;
    store.deviceSessions = rows;
    await writeStore(store);
    result = next as T;
  };
  deviceSessionQueue = deviceSessionQueue.then(run, run);
  await deviceSessionQueue;
  return result;
}

/** Atomically increment and return a named counter (used for invoice numbers). */
export async function nextSequence(key: string): Promise<number> {
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("invoiceCounters");
    const row = await collection.findOneAndUpdate(
      { _id: key } as never,
      { $inc: { seq: 1 }, $setOnInsert: { id: key }, $set: { updatedAt: Date.now() } },
      { upsert: true, returnDocument: "after", includeResultMetadata: false },
    );
    return Number((row as unknown as { seq?: number } | null)?.seq ?? 1);
  }
  let seq = 1;
  const run = async () => {
    const store = await readStore();
    const list = (store.invoiceCounters ??= {});
    const current = list[key];
    seq = Number(current?.seq ?? 0) + 1;
    list[key] = { id: key, seq, updatedAt: Date.now() } as Doc;
    // Already running inside the write queue; write directly to avoid a self-wait.
    await writeStoreNow(store);
  };
  queue = queue.then(run, run);
  await queue;
  return seq;
}

/** Set an invoice number once; concurrent callers cannot overwrite an existing number. */
export async function claimInvoiceNumber(bookingId: string, invoiceNumber: string): Promise<boolean> {
  const now = Date.now();
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("bookings");
    const filter = {
      $and: [
        { $or: [{ _id: bookingId }, { id: bookingId }] },
        { $or: [{ invoiceNumber: { $exists: false } }, { invoiceNumber: null }, { invoiceNumber: "" }] },
      ],
    } as Document;
    const res = await collection.findOneAndUpdate(
      filter as never,
      { $set: { invoiceNumber, invoiceIssuedAt: now, updatedAt: now } },
      { returnDocument: "after", includeResultMetadata: false },
    );
    return Boolean(res);
  }
  let claimed = false;
  const run = async () => {
    const store = await readStore();
    const current = store.bookings?.[bookingId];
    if (!current || current.invoiceNumber) return;
    store.bookings![bookingId] = { ...current, invoiceNumber, invoiceIssuedAt: now, updatedAt: now } as Doc;
    // Already running inside the write queue; write directly to avoid a self-wait.
    await writeStoreNow(store);
    claimed = true;
  };
  queue = queue.then(run, run);
  await queue;
  return claimed;
}

/** Insert-or-update by explicit id (used by upserts such as settings). */
export async function upsert<T extends Record<string, unknown>>(
  col: Collection,
  id: string,
  doc: T,
): Promise<T & { id: string }> {
  return engine.upsert<T>(col, id, doc);
}

export async function remove(col: Collection, id: string): Promise<boolean> {
  return engine.remove(col, id);
}

export async function count(col: Collection): Promise<number> {
  return engine.count(col);
}

export async function resetCollection(col: Collection): Promise<void> {
  return engine.reset(col);
}

/**
 * Atomically reserve a live dispatch for exactly one notified professional.
 * MongoDB provides the production compare-and-set; the file engine serializes
 * competing claims through the same write queue used by local development.
 */
export async function claimDispatchedBooking(
  id: string,
  providerId: string,
  now: number,
): Promise<boolean> {
  if (MONGODB_URI) {
    // Booking documents use string application IDs, not inferred ObjectIds.
    const collection = (await mongoDb()).collection<Document>("bookings");
    const filter = {
      status: "dispatched",
      providerId: "",
      notifiedIds: providerId,
      offerExpiresAt: { $gt: now },
    } as Document;
    const update = {
      $set: {
        status: "accepted",
        providerId,
        acceptedAt: now,
        notifiedIds: [],
        updatedAt: now,
      },
    };
    const options = { returnDocument: "after" as const, includeResultMetadata: false };
    // Booking ids are stored as string _id values by this repository; the
    // MongoDB driver's default Document type otherwise assumes ObjectId.
    const claimed = await collection.findOneAndUpdate({ ...filter, _id: id } as never, update, options)
      ?? await collection.findOneAndUpdate({ ...filter, id } as never, update, options);
    return Boolean(claimed);
  }

  let claimed = false;
  const run = async () => {
    const store = await readStore();
    const current = store.bookings?.[id] as (Doc & {
      status?: string;
      providerId?: string;
      notifiedIds?: string[];
      offerExpiresAt?: number;
    }) | undefined;
    if (
      !current ||
      current.status !== "dispatched" ||
      (current.providerId ?? "") !== "" ||
      !(current.notifiedIds ?? []).includes(providerId) ||
      typeof current.offerExpiresAt !== "number" ||
      current.offerExpiresAt <= now
    ) return;
    store.bookings ??= {};
    store.bookings[id] = {
      ...current,
      status: "accepted",
      providerId,
      acceptedAt: now,
      notifiedIds: [],
      updatedAt: now,
    };
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${process.pid}.claim.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
    await replaceFile(tmp, DB_FILE);
    claimed = true;
  };
  queue = queue.then(run, run);
  await queue;
  return claimed;
}


/**
 * Atomically lock a provider to one active booking. This is separate from
 * dispatch claiming: a provider may receive several offers, but only one
 * booking can reserve their availability across concurrent requests.
 */
export async function claimProviderBooking(providerId: string, bookingId: string): Promise<boolean> {
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("providers");
    const filter = {
      $or: [{ activeBookingId: { $exists: false } }, { activeBookingId: null }, { activeBookingId: "" }],
    } as Document;
    const update = { $set: { activeBookingId: bookingId, availabilityStatus: "busy", status: "Online", availabilityUpdatedAt: Date.now() } };
    const options = { returnDocument: "after" as const, includeResultMetadata: false };
    const claimed = await collection.findOneAndUpdate({ ...filter, _id: providerId } as never, update, options)
      ?? await collection.findOneAndUpdate({ ...filter, id: providerId } as never, update, options);
    return Boolean(claimed);
  }
  let claimed = false;
  const run = async () => {
    const store = await readStore();
    const current = store.providers?.[providerId] as (Doc & { activeBookingId?: string }) | undefined;
    if (!current || (current.activeBookingId && current.activeBookingId !== bookingId)) return;
    store.providers ??= {};
    store.providers[providerId] = { ...current, activeBookingId: bookingId, availabilityStatus: "busy", status: "Online", availabilityUpdatedAt: Date.now() };
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${process.pid}.provider-lock.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
    await replaceFile(tmp, DB_FILE);
    claimed = true;
  };
  queue = queue.then(run, run);
  await queue;
  return claimed;
}

/** Release only the lock owned by this booking; stale requests cannot unlock another job. */
export async function releaseProviderBooking(providerId: string, bookingId: string): Promise<void> {
  if (MONGODB_URI) {
    const collection = (await mongoDb()).collection<Document>("providers");
    const filter = { activeBookingId: bookingId } as Document;
    const update = { $unset: { activeBookingId: "" }, $set: { availabilityStatus: "available", status: "Online", availabilityUpdatedAt: Date.now() } };
    await collection.updateOne({ ...filter, _id: providerId } as never, update);
    await collection.updateOne({ ...filter, id: providerId } as never, update);
    return;
  }
  const run = async () => {
    const store = await readStore();
    const current = store.providers?.[providerId] as (Doc & { activeBookingId?: string }) | undefined;
    if (!current || current.activeBookingId !== bookingId) return;
    store.providers![providerId] = { ...current, activeBookingId: "", availabilityStatus: "available", status: "Online", availabilityUpdatedAt: Date.now() };
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${process.pid}.release.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
    await replaceFile(tmp, DB_FILE);
  };
  queue = queue.then(run, run);
  await queue;
}

/* ── seeding ────────────────────────────────────────────────────── */

type Seeder = (store: Store) => Promise<Store> | Store;
const seeders: Seeder[] = [];

/** Register an idempotent seeder; they run once, on first access. */
export function registerSeeder(fn: Seeder): void {
  seeders.push(fn);
}

let indexesEnsured: Promise<void> | null = null;
async function ensureIndexes(): Promise<void> {
  if (!MONGODB_URI) return;
  if (!indexesEnsured) {
    indexesEnsured = (async () => {
      const db = await mongoDb();
      const tryCreate = async (fn: () => Promise<unknown>) => {
        try { await fn(); } catch (e) {
          const code = (e as { code?: number; codeName?: string } | null)?.code;
          const name = (e as { codeName?: string } | null)?.codeName;
          if (code !== 85 && name !== "IndexOptionsConflict" && code !== 86 && name !== "IndexKeySpecsConflict") throw e;
        }
      };
      await Promise.all([
        tryCreate(() => db.collection("providers").createIndex({ h3Cell: 1 }, { name: "h3Cell_1", background: true })),
        tryCreate(() => db.collection("providers").createIndex({ location: "2dsphere" }, { name: "provider_location_2dsphere", background: true })),
        tryCreate(() => db.collection("bookings").createIndex({ originH3Cell: 1 }, { name: "originH3Cell_1", background: true })),
        // Stable lookup by application id for imported/legacy rows.
        ...["users", "providers", "bookings", "addresses", "complaints", "reviews", "notifications", "wallets", "walletTxns", "walletTopups", "providerPayments", "idempotencyKeys"].map((col) =>
          tryCreate(() => db.collection(col).createIndex({ id: 1 }, { name: "id_1", background: true })),
        ),
        // Login and ownership lookups.
        tryCreate(() => db.collection("users").createIndex({ phone: 1 }, { name: "users_phone_1", background: true })),
        tryCreate(() => db.collection("providers").createIndex({ phone: 1 }, { name: "providers_phone_1", background: true })),
        tryCreate(() => db.collection("providers").createIndex({ verified: 1, availabilityStatus: 1 }, { name: "providers_verified_availability_1", background: true })),
        tryCreate(() => db.collection("addresses").createIndex({ userId: 1 }, { name: "addresses_userId_1", background: true })),
        // Booking polls, dispatch inboxes and scheduled sweeps.
        tryCreate(() => db.collection("bookings").createIndex({ userId: 1, createdAt: -1 }, { name: "bookings_userId_createdAt_1", background: true })),
        tryCreate(() => db.collection("bookings").createIndex({ providerId: 1, createdAt: -1 }, { name: "bookings_providerId_createdAt_1", background: true })),
        tryCreate(() => db.collection("bookings").createIndex({ notifiedIds: 1 }, { name: "bookings_notifiedIds_1", background: true })),
        tryCreate(() => db.collection("bookings").createIndex({ missedProviderIds: 1 }, { name: "bookings_missedProviderIds_1", background: true })),
        tryCreate(() => db.collection("bookings").createIndex({ rejectedProviderIds: 1 }, { name: "bookings_rejectedProviderIds_1", background: true })),
        tryCreate(() => db.collection("bookings").createIndex({ status: 1, scheduledAssignmentAt: 1 }, { name: "bookings_status_scheduledAssignmentAt_1", background: true })),
        tryCreate(() => db.collection("bookings").createIndex({ status: 1, offerExpiresAt: 1 }, { name: "bookings_status_offerExpiresAt_1", background: true })),
        // Notifications, reviews and finance rows.
        tryCreate(() => db.collection("notifications").createIndex({ userId: 1, createdAt: -1 }, { name: "notifications_userId_createdAt_1", background: true })),
        tryCreate(() => db.collection("notifications").createIndex({ phone: 1, createdAt: -1 }, { name: "notifications_phone_createdAt_1", background: true })),
        tryCreate(() => db.collection("reviews").createIndex({ bookingId: 1 }, { name: "reviews_bookingId_1", background: true })),
        tryCreate(() => db.collection("reviews").createIndex({ providerId: 1 }, { name: "reviews_providerId_1", background: true })),
        tryCreate(() => db.collection("reviews").createIndex({ serviceId: 1 }, { name: "reviews_serviceId_1", background: true })),
        tryCreate(() => db.collection("wallets").createIndex({ providerId: 1 }, { name: "wallets_providerId_1", background: true })),
        tryCreate(() => db.collection("walletTxns").createIndex({ providerId: 1, createdAt: -1 }, { name: "walletTxns_providerId_createdAt_1", background: true })),
        tryCreate(() => db.collection("walletTxns").createIndex({ paymentId: 1 }, { name: "walletTxns_paymentId_1", background: true })),
        tryCreate(() => db.collection("complaints").createIndex({ customerId: 1 }, { name: "complaints_customerId_1", background: true })),
        tryCreate(() => db.collection("complaints").createIndex({ providerId: 1 }, { name: "complaints_providerId_1", background: true })),
        tryCreate(() => db.collection("idempotencyKeys").createIndex({ userId: 1, key: 1 }, { name: "idempotencyKeys_userId_key_1", background: true })),
      ]);
    })().catch((e) => { indexesEnsured = null; throw e; });
  }
  await indexesEnsured;
}

/** Every API route calls this first — cheap once the flag exists. */
let readyPromise: Promise<void> | null = null;
export async function ready(): Promise<void> {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build" && !MONGODB_URI) {
      throw new Error("[db] MONGODB_URI is required in production; refusing ephemeral file storage.");
    }
    await engine.seed();
    const { runMigrations } = await import("./migrations");
    await runMigrations();
    await ensureIndexes();
  })();
  try {
    await readyPromise;
  } catch (e) {
    readyPromise = null;
    throw e;
  }
  return readyPromise;
}

/**
 * Short failure token for the readiness endpoint. It names only the failure
 * kind: never the URI, host, database user or password. The raw driver message
 * is not returned because it can repeat the connection string.
 */
function databaseErrorToken(error: unknown): string {
  // The connect wrapper in mongoClient() puts the driver error in `cause`, so
  // collect the chain and match only fixed words, never the returned text.
  const chain: { name?: string; code?: string | number; message?: string }[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    const item = current as { name?: string; code?: string | number; message?: string; cause?: unknown };
    chain.push({ name: item.name, code: item.code, message: item.message });
    current = item.cause;
  }
  const code = chain.map((item) => String(item.code ?? "").toUpperCase()).find(Boolean) ?? "";
  const text = chain.map((item) => `${item.name ?? ""} ${item.message ?? ""}`).join(" ");
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || /ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(text)) return "dns-not-found";
  if (code === "18" || code === "8000" || /bad auth|authentication failed|SCRAM/i.test(text)) return "authentication-failed";
  if (code === "13" || /not authorized|UNAUTHORIZED/i.test(text)) return "not-authorized";
  if (code === "ETIMEDOUT" || code === "ESOCKETTIMEDOUT" || /timed out|timeout/i.test(text)) return "timeout";
  if (code === "ECONNREFUSED" || /ECONNREFUSED|connection refused/i.test(text)) return "connection-refused";
  if (/MongoParseError|invalid scheme|uri must/i.test(text)) return "invalid-uri";
  if (/tls|ssl|certificate/i.test(text)) return "tls-error";
  const driverName = chain.map((item) => item.name).find((name) => /^Mongo/.test(name ?? ""));
  return driverName ?? "unknown-error";
}

/** Read-only connection probe used by the deployment readiness endpoint. */
export async function healthCheck(): Promise<{
  ok: boolean;
  engine: "mongodb" | "file";
  database: string;
  latencyMs?: number;
  error?: string;
}> {
  const started = Date.now();
  if (!MONGODB_URI) {
    const ok = process.env.NODE_ENV !== "production";
    return { ok, engine: "file", database: "local-json", latencyMs: Date.now() - started };
  }
  try {
    await (await mongoDb()).command({ ping: 1 });
    return { ok: true, engine: "mongodb", database: MONGODB_DB, latencyMs: Date.now() - started };
  } catch (error) {
    return { ok: false, engine: "mongodb", database: MONGODB_DB, latencyMs: Date.now() - started, error: databaseErrorToken(error) };
  }
}


/** Idempotent production-only batch upsert for the India postal dataset. */
export async function upsertPostalLocations(rows: Array<Record<string, unknown>>): Promise<{ upserted: number; modified: number }> {
  if (!MONGODB_URI) throw new Error("Postal import requires the production MongoDB connection");
  if (!rows.length || rows.length > 300) throw new Error("Postal import batches must contain 1–300 rows");
  const collection = (await mongoDb()).collection("postalLocations");
  await collection.createIndex({ location: "2dsphere" }, { name: "location_2dsphere" });
  const operations = rows.map((row) => {
    const id = String(row.id);
    const { _id: _ignored, ...fields } = row;
    void _ignored;
    return { updateOne: { filter: { _id: id }, update: { $set: { ...fields, id } }, upsert: true } };
  });
  const result = await collection.bulkWrite(operations as never, { ordered: true });
  return { upserted: result.upsertedCount, modified: result.modifiedCount };
}

/**
 * Find the nearest verified India Post office record for reverse geocoding.
 * These coordinates identify a postal office/locality, NOT the device's GPS
 * fix. Callers must preserve the original device coordinates separately.
 */
export async function nearestPostalLocation(lat: number, lng: number, maxDistanceMeters = 2000): Promise<{
  id: string; state: string; district: string; locality: string; pinCode: string;
  distanceMeters: number; latitude: number; longitude: number;
} | null> {
  if (!MONGODB_URI) return null;
  const rows = await (await mongoDb()).collection("postalLocations").aggregate([
    {
      $geoNear: {
        near: { type: "Point", coordinates: [lng, lat] },
        key: "location",
        distanceField: "distanceMeters",
        maxDistance: maxDistanceMeters,
        spherical: true,
        query: { coordinateStatus: "in_bounds" },
      },
    },
    { $limit: 1 },
    { $project: { _id: 0, id: 1, state: 1, district: 1, locality: 1, pinCode: 1, distanceMeters: 1, latitude: 1, longitude: 1 } },
  ]).toArray();
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id), state: String(row.state ?? ""), district: String(row.district ?? ""),
    locality: String(row.locality ?? ""), pinCode: String(row.pinCode ?? ""),
    distanceMeters: Number(row.distanceMeters), latitude: Number(row.latitude), longitude: Number(row.longitude),
  };
}
