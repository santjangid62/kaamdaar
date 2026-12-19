import { NextResponse } from "next/server";
import { all, ready } from "../../../../server/db";
import { isAuthed, getAdminSession } from "../../../../lib/admin/auth";
import { hasPermission } from "../../../../lib/admin/permissions";
import type { Booking, Provider } from "../../../../lib/types";
import { isPointServiceable } from "../../../../server/service-areas";

export async function GET() {
  await ready();
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "bookings")) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  const [bookingRows, providerRows] = await Promise.all([
    all<Booking>("bookings"),
    all<Provider & { locationUpdatedAt?: number; currentLocation?: { accuracy?: number; capturedAt?: number } }>("providers"),
  ]);
  const now = Date.now();
  const serviceableIds = new Set<string>();
  await Promise.all(providerRows.map(async (provider) => {
    if (Number.isFinite(provider.lat) && Number.isFinite(provider.lng) &&
      Math.abs(provider.lat) <= 90 && Math.abs(provider.lng) <= 180 &&
      await isPointServiceable({ lat: provider.lat, lng: provider.lng })) serviceableIds.add(provider.id);
  }));
  const providers = providerRows
    .filter((provider) => serviceableIds.has(provider.id))
    .map((provider) => {
      const lastSeenAt = provider.locationUpdatedAt ?? provider.currentLocation?.capturedAt ?? provider.availabilityUpdatedAt ?? null;
      const fresh = typeof lastSeenAt === "number" && now - lastSeenAt <= 90_000;
      const status = provider.activeBookingId || provider.availabilityStatus === "busy"
        ? "busy"
        : provider.availabilityStatus === "available" && fresh
          ? "available"
          : provider.availabilityStatus === "available"
            ? "stale"
            : "offline";
      return {
        id: provider.id,
        name: provider.name,
        phone: provider.phone ?? "",
        lat: provider.lat,
        lng: provider.lng,
        status,
        lastSeenAt,
        accuracy: provider.currentLocation?.accuracy ?? null,
        activeBookingId: provider.activeBookingId ?? "",
      };
    });
  const providersById = new Map(providerRows.map((provider) => [provider.id, provider]));
  const active = new Set(["dispatched", "accepted", "scheduled", "enroute", "arrived", "in_progress"]);
  const bookings = bookingRows
    .filter((booking) => active.has(booking.status))
    .sort((a, b) => (b.customerPingAt ?? b.pingAt ?? b.createdAt) - (a.customerPingAt ?? a.pingAt ?? a.createdAt))
    .map((booking) => ({
      id: booking.id,
      serviceName: booking.serviceName,
      status: booking.status,
      phone: booking.phone,
      providerName: booking.providerName,
      providerPhone: providersById.get(booking.providerId)?.phone ?? "",
      address: booking.address,
      customerLivePoint: booking.customerLivePoint ?? null,
      customerPingAt: booking.customerPingAt ?? null,
      providerLivePoint: booking.livePoint ?? booking.providerPoint ?? null,
      providerPingAt: booking.pingAt ?? null,
    }));
  return NextResponse.json({ bookings, providers, generatedAt: now });
}
