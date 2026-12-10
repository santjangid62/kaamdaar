/**
 * Local-only helper for the dev OTP switch.
 *
 * Returns the configured dev OTP so the login screens can show the same code
 * the server checks. It answers `enabled: false` unless BOTH conditions hold:
 *  - `DEV_PHONE_AUTH_ENABLED=true` on this server, and
 *  - the request arrived on a loopback host (localhost / 127.0.0.1 / ::1).
 * A deployed site is never served on a loopback host, so a public deployment
 * cannot expose the dev bypass even if the flag leaks into its environment.
 */
import { NextResponse } from "next/server";
import { isLoopbackRequest } from "../../../../server/dev-auth";

export async function GET(req: Request) {
  if (!isLoopbackRequest(req) || process.env.DEV_PHONE_AUTH_ENABLED !== "true") {
    return NextResponse.json({ enabled: false });
  }
  return NextResponse.json({
    enabled: true,
    otp: process.env.DEV_PHONE_AUTH_OTP || "123456",
  });
}
