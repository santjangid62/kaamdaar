/**
 * Guard test for the local dev OTP login (`action: "dev_verify"`).
 *
 * The test builds the same `Request` objects the route receives and asserts the
 * decision the route uses (`devPhoneLoginError`):
 *  - a loopback Host with `DEV_PHONE_AUTH_ENABLED=true` is allowed (null),
 *  - a public Host answers 403,
 *  - a public X-Forwarded-Host answers 403, even next to a loopback Host,
 *  - the switch off answers 403,
 *  - a missing or malformed `DEV_PHONE_AUTH_OTP` answers 503 (no default code).
 *
 * Run with: node --test dev-login-guard.test.mjs
 */
import { strict as assert } from "node:assert";
import test from "node:test";

process.env.DEV_PHONE_AUTH_ENABLED = "true";
process.env.DEV_PHONE_AUTH_OTP = "123456";

const { devOtpCode, devPhoneLoginError } = await import("../src/server/dev-auth.ts");

/** A dev_verify request with the given host headers. */
function devVerifyRequest(headers = {}) {
  return new Request("http://localhost/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ action: "dev_verify", phone: "8000000000", otp: "123456", platform: "web" }),
  });
}

test("loopback host with the switch on allows dev_verify", () => {
  for (const host of ["localhost:3000", "127.0.0.1:3000", "[::1]:3000"]) {
    assert.equal(devPhoneLoginError(devVerifyRequest({ host })), null, `host ${host} must pass`);
  }
});

test("a public Host returns 403", () => {
  const decision = devPhoneLoginError(devVerifyRequest({ host: "kaamdaar.netlify.app" }));
  assert.equal(decision?.status, 403);
});

test("a public X-Forwarded-Host returns 403 even with a loopback Host", () => {
  const decision = devPhoneLoginError(
    devVerifyRequest({ host: "localhost:3000", "x-forwarded-host": "kaamdaar.netlify.app" }),
  );
  assert.equal(decision?.status, 403);
});

test("the switch off returns 403 on localhost", () => {
  process.env.DEV_PHONE_AUTH_ENABLED = "false";
  try {
    assert.equal(devPhoneLoginError(devVerifyRequest({ host: "localhost:3000" }))?.status, 403);
  } finally {
    process.env.DEV_PHONE_AUTH_ENABLED = "true";
  }
});

test("a missing or malformed DEV_PHONE_AUTH_OTP returns 503 on localhost", () => {
  const original = process.env.DEV_PHONE_AUTH_OTP;
  try {
    for (const value of [undefined, "", "   ", "12345", "1234567", "12ab56"]) {
      if (value === undefined) delete process.env.DEV_PHONE_AUTH_OTP;
      else process.env.DEV_PHONE_AUTH_OTP = value;
      assert.equal(devOtpCode(), null, `value ${JSON.stringify(value)} must not be accepted`);
      assert.equal(
        devPhoneLoginError(devVerifyRequest({ host: "localhost:3000" }))?.status,
        503,
        `value ${JSON.stringify(value)} must be refused`,
      );
    }
    process.env.DEV_PHONE_AUTH_OTP = "654321";
    assert.equal(devOtpCode(), "654321");
    assert.equal(devPhoneLoginError(devVerifyRequest({ host: "localhost:3000" })), null);
  } finally {
    process.env.DEV_PHONE_AUTH_OTP = original;
  }
});
