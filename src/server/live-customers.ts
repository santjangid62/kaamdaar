/**
 * Live customer locations for the Admin panel "Online Customers" page.
 * Location comes from POST /api/location, activity from the active app
 * device session. A customer counts as online for 10 minutes after the
 * last app request or location update.
 */
import { all, ready } from "./db";
import type { Booking, User } from "../lib/types";
import type { DeviceSessionRecord } from "./device-sessions";

export type LiveCustomer = {
  id: string;
  name: string;
  phone: string;
  lat: number | null;
  lng: number | null;
  address: string;
  status: "online" | "stale" | "offline";
  lastSeenAt: number | null;
  accuracy: number | null;
  activeBookingId: string;
  activeBookingService: string;
};

type UserWithLocation = User & {
  locationUpdatedAt?: number;
  currentLocation?: { latitude?: number; longitude?: number; accuracy?: number | null; address?: string; capturedAt?: number };
};

const ACTIVE_BOOKING_STATUSES = new Set(["dispatched", "accepted", "scheduled", "enroute", "arrived", "in_progress"]);
const ONLINE_WINDOW_MS = 10 * 60 * 1000;
const BOOKING_RECENT_MS = 24 * 60 * 60 * 1000;

export async function getLiveCustomers(): Promise<{ customers: LiveCustomer[]; generatedAt: number }> {
  await ready();
  const [userRows, sessionRows, bookingRows] = await Promise.all([
    all<UserWithLocation>("users"),
    all<DeviceSessionRecord>("deviceSessions"),
    all<Booking>("bookings"),
  ]);
  const now = Date.now();

  const activeBookingByUser = new Map<string, { id: string; serviceName: string }>();
  for (const booking of bookingRows) {
    if (!ACTIVE_BOOKING_STATUSES.has(booking.status)) continue;
    // Ignore old stuck bookings; only a booking touched in the last 24 hours is live.
    const stamp = Number((booking as Booking & { updatedAt?: number }).updatedAt ?? booking.createdAt ?? 0);
    if (!stamp || now - stamp > BOOKING_RECENT_MS) continue;
    if (booking.userId && !activeBookingByUser.has(booking.userId)) {
      activeBookingByUser.set(booking.userId, { id: booking.id, serviceName: booking.serviceName });
    }
  }

  const sessionsByAccount = new Map<string, DeviceSessionRecord>();
  for (const row of sessionRows) {
    if (row.role !== "customer" || row.revokedAt || Number(row.expiresAt ?? 0) <= now) continue;
    const previous = sessionsByAccount.get(row.accountId);
    if (!previous || Number(row.lastSeenAt ?? 0) > Number(previous.lastSeenAt ?? 0)) sessionsByAccount.set(row.accountId, row);
  }

  const customers = userRows
    .filter((user) => user.status !== "deleted")
    .map((user) => {
      const deviceSession = sessionsByAccount.get(user.id);
      const point = user.currentLocation;
      const lat = Number(point?.latitude);
      const lng = Number(point?.longitude);
      const hasPoint = Number.isFinite(lat) && Number.isFinite(lng) &&
        Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
      const locationAt = typeof user.locationUpdatedAt === "number"
        ? user.locationUpdatedAt
        : point?.capturedAt ?? null;
      const lastSeenAt = Math.max(locationAt ?? 0, Number(deviceSession?.lastSeenAt ?? 0)) || null;
      // Online only while the app was active in the last 10 minutes. A valid
      // device session alone is not enough: an uninstalled or logged-out app
      // stops sending activity, so it must drop off after the window.
      const fresh = typeof lastSeenAt === "number" && now - lastSeenAt <= ONLINE_WINDOW_MS;
      const activeBooking = activeBookingByUser.get(user.id);
      const status: LiveCustomer["status"] = fresh ? "online" : hasPoint ? "stale" : "offline";
      return {
        id: user.id,
        name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.phone || "Customer",
        phone: user.phone ?? "",
        lat: hasPoint ? lat : null,
        lng: hasPoint ? lng : null,
        address: point?.address ?? "",
        status,
        lastSeenAt,
        accuracy: typeof point?.accuracy === "number" ? point.accuracy : null,
        activeBookingId: activeBooking?.id ?? "",
        activeBookingService: activeBooking?.serviceName ?? "",
      };
    })
    .sort((a, b) => Number(b.lastSeenAt ?? 0) - Number(a.lastSeenAt ?? 0));

  return { customers, generatedAt: now };
}
