import { NextResponse } from "next/server";
import { all, patch, ready } from "../../../../server/db";
import type { Booking, Provider } from "../../../../lib/types";
import { matchProvidersInRings } from "../../../../lib/match";
import { isInsideJaipur } from "../../../../lib/areas";
import { advanceProviderDispatch } from "../../../../server/dispatch";
import { newEvent, appendEvents } from "../../../../server/events";

/** Vercel Cron: starts sequential provider search five hours before each scheduled slot. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = req.headers.get("authorization");
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await ready();
  const now = Date.now();
  const bookings = await all<Booking & {
    scheduledAt?: number;
    scheduledAssignmentAt?: number;
    scheduledAssignmentStatus?: string;
  }>("bookings");
  const due = bookings.filter((booking) =>
    booking.mode === "scheduled" &&
    booking.status === "scheduled" &&
    !booking.providerId &&
    (booking.scheduledAssignmentStatus ?? "waiting") === "waiting" &&
    (booking.scheduledAssignmentAt ?? ((booking.scheduledAt ?? 0) - 5 * 60 * 60_000)) <= now &&
    (booking.scheduledAt ?? 0) > now
  );
  const results: Array<{ bookingId: string; notified: number; queued: number }> = [];
  for (const booking of due) {
    if (!booking.originPoint || !isInsideJaipur(booking.originPoint)) continue;
    const providers = await all<Provider>("providers");
    const candidates = matchProvidersInRings(
      providers.filter((provider) => isInsideJaipur(provider) && provider.verified === true),
      booking.serviceId,
      booking.originPoint,
    );
    const startedAt = Date.now();
    const updated = await patch<Booking>("bookings", booking.id, {
      status: "dispatched",
      scheduledAssignmentStatus: "searching",
      scheduledAssignmentStartedAt: startedAt,
      dispatchStartedAt: startedAt,
      dispatchDeadlineAt: startedAt + 5 * 60_000,
      offerExpiresAt: startedAt,
      dispatchRingKm: 0,
      dispatchRadiusKm: 0,
      dispatchCursor: 0,
      dispatchQueueIds: candidates.map((candidate) => candidate.provider.id),
      dispatchRingIds: [],
      notifiedIds: [],
      missedProviderIds: [],
      rejectedProviderIds: [],
      providerOfferHistory: [],
      events: appendEvents(booking.events, [
        newEvent("system", "scheduled_assignment_started", `Automatic provider assignment started five hours before the scheduled slot; ${candidates.length} matching provider(s) queued`, { status: "dispatched" }),
      ]),
    });
    if (!updated) continue;
    await advanceProviderDispatch(booking.id);
    const latest = await all<Booking>("bookings").then((rows) => rows.find((row) => row.id === booking.id));
    results.push({
      bookingId: booking.id,
      notified: latest?.dispatchNotifiedTotal ?? 0,
      queued: candidates.length,
    });
  }
  return NextResponse.json({ processed: results.length, results, checkedAt: now });
}
