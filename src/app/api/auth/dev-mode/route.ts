/**
 * Local-only helper for the dev OTP switch.
 *
 * Returns the configured dev OTP so the login screens can show the same code
 * the server checks. It answers `enabled: false` unless ALL conditions hold:
 *  - `DEV_PHONE_AUTH_ENABLED=true` on this server,
 *  - the request arrived on a loopback host (localhost / 127.0.0.1 / ::1), and
 *  - `DEV_PHONE_AUTH_OTP` is a real 6-digit code (there is no default code).
 * A deployed site is never served on a loopback host, so a public deployment
 * cannot expose the dev bypass even if the flag leaks into its environment.
 */
import { NextResponse } from "next/server";
import { devOtpCode, isLoopbackRequest } from "../../../../server/dev-auth";

export async function GET(req: Request) {
  const otp = devOtpCode();
  if (!isLoopbackRequest(req) || process.env.DEV_PHONE_AUTH_ENABLED !== "true" || !otp) {
    return NextResponse.json({ enabled: false });
  }
  return NextResponse.json({ enabled: true, otp });
}
