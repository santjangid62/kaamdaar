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
  const zones = new Map<string, { h3Cell: string; availableProviders: number; busyProviders: number; requests24h: number }>();
  for (const provider of providers) {
    if (!provider.h3Cell || provider.h3Resolution !== 8) continue;
    const row = zones.get(provider.h3Cell) ?? { h3Cell: provider.h3Cell, availableProviders: 0, busyProviders: 0, requests24h: 0 };
    row.availableProviders += provider.availabilityStatus === "available" && !provider.activeBookingId ? 1 : 0;
    row.busyProviders += provider.activeBookingId ? 1 : 0;
    zones.set(provider.h3Cell, row);
  }
  for (const booking of recent) {
    if (booking.originH3Cell && booking.originH3Resolution === 8) {
      const row = zones.get(booking.originH3Cell) ?? {
        h3Cell: booking.originH3Cell, availableProviders: 0, busyProviders: 0, requests24h: 0,
      };
      row.requests24h += 1;
      zones.set(booking.originH3Cell, row);
    }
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
    demandSupplyByH3Cell: [...zones.values()].map((zone) => ({
      ...zone,
      demandSupplyRatio: zone.availableProviders > 0 ? Number((zone.requests24h / zone.availableProviders).toFixed(2)) : null,
    })).sort((a, b) => b.requests24h - a.requests24h),
    note: "Demand counts begin with bookings created after originH3Cell was added. Historical bookings are not backfilled. P90 ETA error needs a larger labelled sample.",
  });
}
