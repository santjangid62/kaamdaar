/**
 * GET /api/stats — public live counters for the marketing pages.
 *
 * Every number is computed from the same database the admin panel edits, so
 * the home page never shows a made-up figure. Polled by <LiveStats /> on the
 * home page (20s) so the counters move as Pros go online and bookings finish.
 */
import { NextResponse } from "next/server";
import { getStats } from "../../../server/stats";

export async function GET() {
  return NextResponse.json(await getStats(), {
    headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" },
  });
}
