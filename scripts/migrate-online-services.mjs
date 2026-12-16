/**
 * Adds online-delivery services (live video classes) and assigns them to the
 * demo teacher provider in the configured MongoDB database. Idempotent.
 *
 * Usage: node scripts/migrate-online-services.mjs
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";

async function loadEnvFile() {
  try {
    const raw = await fs.readFile(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      const key = match[1];
      if (process.env[key] !== undefined) continue;
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  } catch {
    // no .env.local: rely on process env
  }
}

const ONLINE_SERVICES = [
  {
    id: "online-maths-tutoring",
    name: "Online Maths Tutoring",
    category: "Online Learning",
    tagline: "Live one-to-one maths class for your selected topic",
    description: "Book a verified teacher for a live online maths class. Share the class, chapter or doubt in the topic note and the teacher explains it step by step.",
    includes: ["Live 1-to-1 online class", "Topic and doubt clearing", "Practice questions"],
    excludes: ["In-person home visit", "Exam paper checking", "Printed study material"],
    duration: "60 min",
    durationMinutes: 60,
    deliveryMode: "online",
    price: 299,
    unit: "per task",
    popular: true,
  },
  {
    id: "online-science-tutoring",
    name: "Online Science Tutoring",
    category: "Online Learning",
    tagline: "Live science class for school topics and doubts",
    description: "A verified teacher takes a live online class for Physics, Chemistry or Biology topics. Add the class and topic so the teacher can prepare before the session.",
    includes: ["Live 1-to-1 online class", "Concept explanation", "Doubt clearing"],
    excludes: ["Lab practical session", "In-person home visit", "Exam paper checking"],
    duration: "60 min",
    durationMinutes: 60,
    deliveryMode: "online",
    price: 349,
    unit: "per task",
  },
  {
    id: "online-english-speaking",
    name: "Online Spoken English Class",
    category: "Online Learning",
    tagline: "Live speaking practice with a verified teacher",
    description: "Practice spoken English in a live one-to-one online class. Tell the teacher your level and topic, such as interview practice or daily conversation.",
    includes: ["Live 1-to-1 online class", "Speaking practice", "Simple feedback"],
    excludes: ["In-person home visit", "Written exam coaching", "Certificate"],
    duration: "45 min",
    durationMinutes: 45,
    deliveryMode: "online",
    price: 299,
    unit: "per task",
  },
];

async function main() {
  await loadEnvFile();
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) throw new Error("MONGODB_URI is not set");
  const dbName = process.env.MONGODB_DB?.trim() || "kaamdaar";
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
  await client.connect();
  const db = client.db(dbName);
  try {
    // Category
    const category = await db.collection("categories").findOne({ $or: [{ id: "online-learning" }, { name: "Online Learning" }] });
    if (!category) {
      const maxCategory = await db.collection("categories").find({}).sort({ order: -1 }).limit(1).toArray();
      const order = Number(maxCategory[0]?.order ?? 0) + 1;
      await db.collection("categories").insertOne({
        _id: "online-learning",
        id: "online-learning",
        name: "Online Learning",
        active: true,
        order,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      console.log("added category Online Learning");
    } else {
      console.log("category already exists:", category.id ?? category.name);
    }

    // Services
    let maxOrderRow = await db.collection("services").find({ parent: { $in: ["", null] } }).sort({ order: -1 }).limit(1).toArray();
    let nextOrder = Number(maxOrderRow[0]?.order ?? 0);
    for (const service of ONLINE_SERVICES) {
      const existing = await db.collection("services").findOne({ $or: [{ _id: service.id }, { id: service.id }] });
      if (existing) {
        await db.collection("services").updateOne({ _id: existing._id }, {
          $set: {
            deliveryMode: "online",
            durationMinutes: service.durationMinutes,
            active: true,
            updatedAt: Date.now(),
          },
        });
        console.log("updated existing service:", service.id);
      } else {
        nextOrder += 1;
        await db.collection("services").insertOne({
          ...service,
          _id: service.id,
          id: service.id,
          parent: "",
          active: true,
          order: nextOrder,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        console.log("added service:", service.id);
      }
    }

    // Assign online services to the demo provider used for testing
    const provider = await db.collection("providers").findOne({
      $or: [{ id: "demo-provider-1" }, { phone: { $in: ["+919999900006", "9999900006"] } }],
    });
    if (provider) {
      const current = Array.isArray(provider.services) ? provider.services : [];
      const merged = [...new Set([...current, ...ONLINE_SERVICES.map((s) => s.id)])];
      await db.collection("providers").updateOne({ _id: provider._id }, {
        $set: { services: merged, updatedAt: Date.now() },
      });
      console.log("provider", provider.id ?? provider._id, "services:", merged.join(", "));
      const wallet = await db.collection("wallets").findOne({ $or: [{ providerId: provider.id ?? provider._id }, { id: provider.id ?? provider._id }] });
      console.log("provider wallet:", wallet ? `${wallet.balance}` : "missing");
    } else {
      console.log("demo-provider-1 not found; no provider assigned");
    }

    const online = await db.collection("services").find({ deliveryMode: "online" }).project({ id: 1, name: 1 }).toArray();
    console.log("online services now:", online.map((s) => s.id ?? s.name).join(", "));
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
