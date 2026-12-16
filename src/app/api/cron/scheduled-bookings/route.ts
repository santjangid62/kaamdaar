import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { all, claimScheduledBooking, get, ready } from "../../../../server/db";
import type { Booking, Provider } from "../../../../lib/types";
import { matchProvidersInRings } from "../../../../lib/match";
import { isInsideJaipur } from "../../../../lib/areas";
import { advanceProviderDispatch } from "../../../../server/dispatch";
import { newEvent, appendEvents } from "../../../../server/events";
import { safeEqualText } from "../../../../server/security";

function slotStartMinutes(value: string): number | null {
  const match = value.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const meridiem = match[3]?.toUpperCase();
  if (minute > 59 || hour > 23 || (meridiem && (hour < 1 || hour > 12))) return null;
  if (meridiem === "AM" && hour === 12) hour = 0;
  if (meridiem === "PM" && hour !== 12) hour += 12;
  return hour * 60 + minute;
}

function overlaps(start: number, end: number, otherStart: number, otherEnd: number): boolean {
  return start < otherEnd && otherStart < end;
}

/** Netlify Scheduled Function: starts sequential provider search five hours before each scheduled slot. */
export async function GET(req: Request) {
  const deviceSecret = process.env.DEVICE_SESSION_SECRET || "";
  const secret = process.env.CRON_SECRET || (
    deviceSecret.length >= 32
      ? createHmac("sha256", deviceSecret).update("kaamdaar:scheduled-bookings:cron:v1").digest("hex")
      : ""
  );
  const authorization = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqualText(authorization, `Bearer ${secret}`)) {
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
  const [providers, services] = due.length > 0
    ? await Promise.all([
        all<Provider>("providers"),
        all<{ id: string; durationMinutes?: number; duration?: string }>("services"),
      ])
    : [[], []];
  for (const booking of due) {
    if (!booking.originPoint || !isInsideJaipur(booking.originPoint)) continue;
    const service = services.find((row) => row.id === booking.serviceId);
    const duration = Math.max(30, Number(booking.durationMinutes) ||
      Number(service?.durationMinutes) ||
      Number(String(service?.duration ?? "").match(/\d+/)?.[0] ?? 60));
    const requestedStart = slotStartMinutes(booking.slot ?? "");
    if (requestedStart == null) continue;
    const eligibleProviders = providers.filter((provider) => {
      if (!isInsideJaipur(provider) || provider.verified !== true || provider.availabilityStatus !== "available") return false;
      if (provider.activeBookingId) return false;
      return !bookings.some((existing) => {
        if (existing.id === booking.id || existing.providerId !== provider.id ||
            existing.date !== booking.date ||
            ["cancelled", "completed", "pending_confirm"].includes(existing.status)) return false;
        const existingStart = slotStartMinutes(existing.slot ?? "");
        if (existingStart == null) return false;
        const existingDuration = Math.max(30, Number(existing.durationMinutes) || 60);
        return overlaps(requestedStart, requestedStart + duration, existingStart, existingStart + existingDuration);
      });
    });
    const candidates = matchProvidersInRings(
      eligibleProviders,
      booking.serviceId,
      booking.originPoint,
      booking.tierPreference ?? "both",
    );
    const startedAt = Date.now();
    const expectedAssignmentAt = booking.scheduledAssignmentAt ??
      ((booking.scheduledAt ?? 0) - 5 * 60 * 60_000);
    const expectedScheduledAt = booking.scheduledAt ?? 0;
    const claimed = await claimScheduledBooking(booking.id, expectedAssignmentAt, expectedScheduledAt, {
      status: "dispatched",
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
    if (!claimed) continue;
    await advanceProviderDispatch(booking.id);
    const latest = await get<Booking>("bookings", booking.id);
    results.push({
      bookingId: booking.id,
      notified: latest?.dispatchNotifiedTotal ?? 0,
      queued: candidates.length,
    });
  }
  return NextResponse.json({ processed: results.length, results, checkedAt: now });
}
