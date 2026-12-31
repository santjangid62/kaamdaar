const BASE = "http://127.0.0.1:54138";
const PHONE = "+919000000002";

async function request(path, options = {}, cookie = "") {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, { ...options, headers });
  const setCookie = res.headers.get("set-cookie") || "";
  const match = setCookie.match(/kaamdaar_session=([^;]+)/);
  const nextCookie = match ? `kaamdaar_session=${match[1]}` : cookie;
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, cookie: nextCookie };
}

// First login to obtain a session.
const send1 = await request("/api/auth", {
  method: "POST",
  body: JSON.stringify({ action: "send_otp", phone: PHONE, role: "provider", platform: "web" }),
});
if (send1.status !== 200) throw new Error(`send_otp 1 failed: ${JSON.stringify(send1.data)}`);

const verify1 = await request("/api/auth", {
  method: "POST",
  body: JSON.stringify({ action: "verify_otp", phone: PHONE, role: "provider", platform: "web", otp: send1.data.otp }),
});
if (verify1.status !== 200) throw new Error(`verify_otp 1 failed: ${JSON.stringify(verify1.data)}`);

// Put the provider offline, then confirm it is offline.
const off = await request("/api/providers/me", {
  method: "PATCH",
  body: JSON.stringify({ availabilityStatus: "offline" }),
}, verify1.cookie);
if (off.status !== 200 || off.data?.provider?.availabilityStatus !== "offline") {
  throw new Error(`could not set offline: ${JSON.stringify(off.data)}`);
}

const before = await request("/api/providers/me", {}, verify1.cookie);
if (before.data?.provider?.availabilityStatus !== "offline") {
  throw new Error(`provider not offline before second login: ${JSON.stringify(before.data)}`);
}

// Second login should bring the verified provider online.
const send2 = await request("/api/auth", {
  method: "POST",
  body: JSON.stringify({ action: "send_otp", phone: PHONE, role: "provider", platform: "web" }),
});
if (send2.status !== 200) throw new Error(`send_otp 2 failed: ${JSON.stringify(send2.data)}`);

const verify2 = await request("/api/auth", {
  method: "POST",
  body: JSON.stringify({ action: "verify_otp", phone: PHONE, role: "provider", platform: "web", otp: send2.data.otp }),
});
if (verify2.status !== 200) throw new Error(`verify_otp 2 failed: ${JSON.stringify(verify2.data)}`);

const after = await request("/api/providers/me", {}, verify2.cookie);
console.log("availabilityStatus after login:", after.data?.provider?.availabilityStatus);
if (after.data?.provider?.availabilityStatus !== "available") {
  throw new Error("provider did not become online on login");
}
console.log("PASS: provider becomes online on login");
