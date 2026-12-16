import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { ready } from "../../../../server/db";
import { sweepNoShows } from "../../../../server/no-show";
import { safeEqualText } from "../../../../server/security";

function cronSecret(): string {
  const dedicated = process.env.CRON_SECRET || "";
  if (dedicated) return dedicated;
  const deviceSecret = process.env.DEVICE_SESSION_SECRET || "";
  if (deviceSecret.length < 32) return "";
  return createHmac("sha256", deviceSecret).update("kaamdaar:no-shows:cron:v1").digest("hex");
}

/**
 * Runs every minute in production. A Pro who accepted but never arrived loses
 * the job and pays the penalty; a customer who is not home cancels the job.
 */
export async function GET(req: Request) {
  const secret = cronSecret();
  const authorization = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqualText(authorization, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await ready();
  const result = await sweepNoShows();
  return NextResponse.json({ ...result, checkedAt: Date.now() });
}
