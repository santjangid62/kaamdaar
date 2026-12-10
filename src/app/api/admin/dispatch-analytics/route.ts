import { NextResponse } from "next/server";
import { all, ready } from "../../../../server/db";
import { isAuthed } from "../../../../lib/admin/auth";
import type { Booking, Provider } from "../../../../lib/types";

/** Privacy-safe dispatch funnel and H3 zone supply/demand snapshot for Admin. */
export async function GET() {
  await ready();
  if (!await isAuthed()) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  const [bookings, providers] = await Promise.all([
    all<Booking>("bookings"),
    all<Provider>("providers"),
  ]);
  const now = Date.now();
  const since = now - 24 * 60 * 60_000;
  const recent = bookings.filter((booking) => booking.createdAt >= since);
  const recentCompleted = recent.filter((booking) => booking.status === "completed");
  const etaErrors = recentCompleted.map((booking) => booking.etaErrorMinutes)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const byStatus = Object.fromEntries([
    "dispatched", "accepted", "scheduled", "enroute", "arrived",
    "in_progress", "pending_confirm", "completed", "cancelled",
  ].map((status) => [status, recent.filter((booking) => booking.status === status).length]));
  const zones = new Map<string, { h3Cell: string; providers: number; activeJobs: number; requests24h: number }>();
  for (const provider of providers) {
    if (!provider.h3Cell || provider.h3Resolution !== 8) continue;
    const row = zones.get(provider.h3Cell) ?? { h3Cell: provider.h3Cell, providers: 0, activeJobs: 0, requests24h: 0 };
    row.providers += provider.availabilityStatus === "available" && !provider.activeBookingId ? 1 : 0;
    row.activeJobs += provider.activeBookingId ? 1 : 0;
    zones.set(provider.h3Cell, row);
  }
  for (const booking of recent) {
    if (!booking.originPoint) continue;
    // Customer-side demand is intentionally not assigned to a provider cell.
    // It is counted in a separate aggregate to avoid implying exact pickup-cell
    // attribution until the booking origin H3 snapshot is persisted.
  }
  return NextResponse.json({
    window: "last_24_hours",
    generatedAt: new Date(now).toISOString(),
    totals: {
      requests: recent.length,
      completed: recentCompleted.length,
      providerOffersSent: recent.reduce((sum, booking) => sum + Number(booking.dispatchNotifiedTotal ?? 0), 0),
      offerTimeouts: recent.reduce((sum, booking) => sum + (booking.missedProviderIds?.length ?? 0), 0),
      assignmentFailures: recent.filter((booking) => Boolean(booking.dispatchFailedAt)).length,
      averageEtaErrorMinutes: etaErrors.length ? Number((etaErrors.reduce((a, b) => a + b, 0) / etaErrors.length).toFixed(2)) : null,
      etaMaeMinutes: etaErrors.length ? Number((etaErrors.reduce((sum, value) => sum + Math.abs(value), 0) / etaErrors.length).toFixed(2)) : null,
    },
    byStatus,
    providerSupplyByH3Cell: [...zones.values()].sort((a, b) => b.providers - a.providers),
    note: "Demand-by-cell and P90 ETA error will be enabled after customer-origin H3 snapshots and a larger labelled ETA sample are available.",
  });
}
