import { strict as assert } from "node:assert";
import test from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { register } from "node:module";

register(
  new URL(
    "data:text/javascript," +
      encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context); }
  catch (error) {
    if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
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

process.env.MONGODB_URI = "";
process.env.VERCEL = "1";
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
process.env.FIREBASE_PROJECT_ID = "test-project";

const DATA_DIR = "/tmp/kaamdaar-customer-push-data";
process.env.KAAMDAAR_DATA_DIR = DATA_DIR;
const DB_FILE = path.join(DATA_DIR, "db.json");

const { notifyCustomerPush, sendCustomerPush } = await import("../src/server/fcm.ts");
const { get } = await import("../src/server/db.ts");

test.afterEach(() => {
  delete globalThis.fetch;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
  process.env.FIREBASE_PROJECT_ID = "test-project";
});

test("notifyCustomerPush reads the customer's saved tokens and sends a visible FCM push", async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify({
    seeded: true,
    users: {
      u1: { id: "u1", phone: "+919000000001", fcmTokens: ["token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"], fcmPlatform: "android" },
    },
  }), "utf8");

  // Minimal fake service account key is not needed because fetch is mocked.
  const { generateKeyPairSync } = await import("node:crypto");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: "kaamdaar-test",
    client_email: "push@kaamdaar-test.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  });

  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "test-access-token", expires_in: 3600 }), { status: 200 });
    }
    if (String(url).includes("fcm.googleapis.com")) {
      return new Response(JSON.stringify({ name: "projects/kaamdaar-test/messages/123" }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };

  const result = await notifyCustomerPush("u1", {
    type: "booking_accepted",
    title: "Provider accepted your booking",
    body: "Ramesh accepted your Kitchen Cleaning booking and will arrive in about 12 min.",
    bookingId: "bkg-1",
  });

  assert.deepEqual({ tokens: result.tokens, sent: result.sent, failed: result.failed }, { tokens: 1, sent: 1, failed: 0 });
  const sendCall = calls.find((call) => call.url.includes("fcm.googleapis.com"));
  assert.ok(sendCall, "FCM send request must be made");
  assert.match(sendCall.url, /projects\/test-project\/messages:send$/);
  assert.equal(sendCall.init.headers.authorization, "Bearer test-access-token");
  const body = JSON.parse(sendCall.init.body);
  assert.equal(body.message.token, "token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(body.message.notification.title, "Provider accepted your booking");
  assert.equal(body.message.notification.body, "Ramesh accepted your Kitchen Cleaning booking and will arrive in about 12 min.");
  assert.equal(body.message.data.type, "booking_accepted");
  assert.equal(body.message.data.bookingId, "bkg-1");
  assert.equal(body.message.android.priority, "HIGH");
  assert.equal(body.message.android.notification.channelId, "kaamdaar_updates_v1");
  assert.equal(body.message.webpush.notification.title, "Provider accepted your booking");
});

test("notifyCustomerPush sends nothing when the customer has no device token", async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify({
    seeded: true,
    users: { u2: { id: "u2", phone: "+919000000002" } },
  }), "utf8");

  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response("{}", { status: 200 });
  };
  const result = await notifyCustomerPush("u2", { type: "test", title: "Test", body: "Test body" });
  assert.equal(result.tokens, 0);
  assert.equal(result.sent, 0);
  assert.equal(called, false);
});

test("notifyCustomerPush removes tokens that FCM rejects as unregistered", async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  const goodToken = "token-good-cccccccccccccccccccccccccccccccccccccc";
  const deadToken = "token-dead-dddddddddddddddddddddddddddddddddddd";
  await fs.writeFile(DB_FILE, JSON.stringify({
    seeded: true,
    users: { u3: { id: "u3", phone: "+919000000003", fcmTokens: [goodToken, deadToken], fcmPlatform: "android" } },
  }), "utf8");

  const { generateKeyPairSync } = await import("node:crypto");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: "kaamdaar-test",
    client_email: "push@kaamdaar-test.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  });

  globalThis.fetch = async (url, init) => {
    if (String(url).includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "test-access-token", expires_in: 3600 }), { status: 200 });
    }
    const body = JSON.parse(init.body);
    if (body.message.token === deadToken) {
      return new Response(JSON.stringify({
        error: {
          code: 404,
          message: "Requested entity was not found.",
          status: "NOT_FOUND",
          details: [{ errorCode: "UNREGISTERED" }],
        },
      }), { status: 404 });
    }
    return new Response(JSON.stringify({ name: "projects/kaamdaar-test/messages/1" }), { status: 200 });
  };

  const result = await notifyCustomerPush("u3", {
    type: "booking_accepted",
    title: "Provider accepted your booking",
    body: "Your booking was accepted.",
    bookingId: "bkg-3",
  });

  assert.equal(result.sent, 1);
  assert.equal(result.failed, 1);
  assert.deepEqual(result.invalidTokens, [deadToken]);
  const saved = await get("users", "u3");
  assert.deepEqual(saved.fcmTokens, [goodToken]);
  assert.equal(saved.fcmPlatform, "android");
});

test("sendCustomerPush reports a failed FCM response without throwing", async () => {
  const { generateKeyPairSync } = await import("node:crypto");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: "kaamdaar-test",
    client_email: "push@kaamdaar-test.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "test-access-token", expires_in: 3600 }), { status: 200 });
    }
    return new Response("UNREGISTERED", { status: 404 });
  };
  const result = await sendCustomerPush(["token-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"], {
    type: "booking_completed",
    title: "Booking completed",
    body: "Your service is complete.",
    bookingId: "bkg-2",
  });
  assert.equal(result.sent, 0);
  assert.equal(result.failed, 1);
  assert.ok(result.errors.some((message) => message.includes("404")));
});
