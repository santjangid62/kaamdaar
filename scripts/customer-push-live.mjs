/**
 * Live customer push check.
 *
 *   node scripts/customer-push-live.mjs            # list customers with saved tokens
 *   node scripts/customer-push-live.mjs --send     # send a test push to the newest customer token
 *   node scripts/customer-push-live.mjs --send 9876543210
 *
 * Loads kaamdaar/.env.local so it talks to the same database and Firebase
 * project as the local dev server. Read-only until --send is used.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { register } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

// Load .env.local without overriding variables that are already set.
const envFile = path.join(root, ".env.local");
for (const rawLine of readFileSync(envFile, "utf8").split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line || line.startsWith("#")) continue;
  const eq = line.indexOf("=");
  if (eq < 1) continue;
  const key = line.slice(0, eq).trim();
  let value = line.slice(eq + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  if (process.env[key] === undefined) process.env[key] = value;
}

register(
  new URL(
    "data:text/javascript," +
      encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context); }
  catch (error) {
    if (specifier.startsWith(".") && !/\\\\.[cm]?[jt]sx?$/.test(specifier)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        try { return await next(specifier + ext, context); } catch {}
      }
    }
    throw error;
  }
}
`),
  ),
);

const { all } = await import("../src/server/db.ts");
const { sendCustomerPush } = await import("../src/server/fcm.ts");

const args = process.argv.slice(2);
const doSend = args.includes("--send");
const phoneQuery = args.find((arg) => !arg.startsWith("--")) ?? "";

const digits = (value) => String(value ?? "").replace(/\D/g, "").slice(-10);
const maskPhone = (value) => {
  const d = digits(value);
  return d.length === 10 ? `+91-******${d.slice(-4)}` : "(no phone)";
};

const users = await all("users");
const providers = await all("providers");
const providerPhones = new Set(providers.map((p) => digits(p.phone)).filter(Boolean));

const customers = users
  .filter((u) => Array.isArray(u.fcmTokens) && u.fcmTokens.length > 0)
  .filter((u) => !providerPhones.has(digits(u.phone)));

console.log(`Saved device tokens on customer accounts: ${customers.length}`);
customers.forEach((u, index) => {
  const last = u.fcmTokens[u.fcmTokens.length - 1];
  console.log(
    `  [${index + 1}] ${maskPhone(u.phone)}  id=${u.id}  tokens=${u.fcmTokens.length}  platform=${u.fcmPlatform ?? "?"}  tokenTail=${String(last).slice(-8)}  updatedAt=${u.updatedAt ?? "?"}`,
  );
});

if (!doSend) {
  console.log("\nRun with --send (and optionally a phone number) to send a test push.");
  process.exit(0);
}

const target = phoneQuery
  ? customers.find((u) => digits(u.phone).includes(digits(phoneQuery)))
  : customers
      .slice()
      .sort((a, b) => Number(b.updatedAt ?? 0) - Number(a.updatedAt ?? 0))[0];

if (!target) {
  console.log("\nNo matching customer with a saved token. Log in on the customer app first.");
  process.exit(1);
}

console.log(`\nSending test push to ${maskPhone(target.phone)} (${target.fcmTokens.length} token(s))...`);
const result = await sendCustomerPush(target.fcmTokens, {
  type: "test_push",
  title: "Kaamdaar test push",
  body: "Test push from Kaamdaar server. If you see this, customer push works.",
  ttlSeconds: 600,
});
console.log(JSON.stringify(result, null, 2));
if (result.sent === 0) {
  console.log("\nFCM did not accept the message. Check that the Firebase Cloud Messaging API is enabled for active-valve-162810, then try again.");
  process.exit(1);
}
console.log("\nFCM accepted the message. Check the notification on the customer device.");
process.exit(0);
