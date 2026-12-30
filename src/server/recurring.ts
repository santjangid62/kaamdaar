/**
 * Recurring bookings: when a recurring booking is created or one occurrence
 * completes, schedule the next occurrence for the next selected weekday as a
 * normal scheduled booking (provider assignment starts 5 hours before the slot).
 */
import { insert, listWhere, uid } from "./db";
import type { Booking } from "../lib/types";
import { newEvent } from "./events";

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

function istDateKey(ms: number): string {
  const d = new Date(ms + 5.5 * 3600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function weekdayKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return DAY_KEYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function slotMinutes(slot: string): number | null {
  const match = slot.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const meridiem = match[3]?.toUpperCase();
  if (minute > 59 || hour > 23 || (meridiem && (hour < 1 || hour > 12))) return null;
  if (meridiem === "AM" && hour === 12) hour = 0;
  if (meridiem === "PM" && hour !== 12) hour += 12;
  return hour * 60 + minute;
}

function istMs(dateKey: string, minutes: number): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y, m - 1, d) + minutes * 60_000 - 5.5 * 3600_000;
}

const DEAD_STATUSES = new Set(["cancelled", "refunded", "no_provider", "expired"]);

export async function scheduleNextRecurring(raw: Booking | Record<string, unknown>): Promise<string | null> {
  const booking = raw as Record<string, unknown>;
  if (booking.mode !== "recurring") return null;
  if (DEAD_STATUSES.has(String(booking.status ?? ""))) return null;
  const days = Array.isArray(booking.recurringDays)
    ? [...new Set((booking.recurringDays as unknown[]).map((d) => String(d ?? "").toLowerCase().slice(0, 3)))]
    : [];
  const validDays = days.filter((d) => (DAY_KEYS as readonly string[]).includes(d));
  if (validDays.length === 0) return null;
  const userId = String(booking.userId ?? "");
  if (!userId) return null;
  const until = typeof booking.recurringUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(booking.recurringUntil)
    ? booking.recurringUntil
    : "";
  const rootId = String(booking.recurringParentId || booking.id);
  const todayKey = istDateKey(Date.now());
  const bookingDate = typeof booking.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(booking.date) ? booking.date : "";
  const base = bookingDate && bookingDate >= todayKey ? bookingDate : todayKey;

  let next: string | null = null;
  for (let i = 1; i <= 30; i++) {
    const key = addDays(base, i);
    if (until && key > until) break;
    if (validDays.includes(weekdayKey(key))) {
      next = key;
      break;
    }
  }
  if (!next) return null;
  const slot = String(booking.slot ?? "09:00 AM");
  const minutes = slotMinutes(slot) ?? 9 * 60;
  const scheduledAt = istMs(next, minutes);
  if (!Number.isFinite(scheduledAt) || scheduledAt <= Date.now() + 10 * 60_000) return null;

  // Never double-schedule the same repeat date for the same recurring series.
  const existing = await listWhere<Record<string, unknown>>(
    "bookings",
    { userId, date: next },
    (b) =>
      b.userId === userId &&
      (b.recurringParentId === rootId || b.id === rootId) &&
      b.date === next &&
      !DEAD_STATUSES.has(String(b.status ?? "")),
  );
  if (existing.length > 0) return null;

  const created = await insert("bookings", {
    address: booking.address,
    mode: "scheduled",
    date: next,
    slot,
    notes: booking.notes ?? "",
    bookFor: booking.bookFor ?? "self",
    contactName: booking.contactName,
    contactPhone: booking.contactPhone,
    extraServiceIds: booking.extraServiceIds,
    recurringDays: validDays,
    recurringUntil: until || undefined,
    recurringParentId: rootId,
    userId,
    providerId: "",
    providerName: "",
    providerProfile: undefined,
    providerPoint: undefined,
    phone: booking.phone ?? "",
    serviceId: booking.serviceId,
    serviceName: booking.serviceName,
    deliveryMode: booking.deliveryMode,
    selectedSubServiceIds: booking.selectedSubServiceIds,
    serviceItems: booking.serviceItems,
    durationMinutes: booking.durationMinutes,
    duration: booking.duration,
    subtotal: booking.subtotal,
    discount: booking.discount,
    couponCode: booking.couponCode,
    couponName: booking.couponName,
    taxableAmount: booking.taxableAmount,
    cgst: booking.cgst,
    sgst: booking.sgst,
    totalGst: booking.totalGst,
    grandTotal: booking.grandTotal,
    amount: booking.amount,
    paymentStatus: "unpaid",
    commission: booking.commission,
    status: "scheduled",
    tierPreference: booking.tierPreference,
    createdAt: Date.now(),
    scheduledAt,
    scheduledAssignmentAt: scheduledAt - 5 * 3600_000,
    scheduledAssignmentStatus: "waiting",
    notifiedIds: [],
    dispatchQueueIds: [],
    dispatchCursor: 0,
    missedProviderIds: [],
    rejectedProviderIds: [],
    providerOfferHistory: [],
    originPoint: booking.originPoint,
    originH3Cell: booking.originH3Cell,
    events: [newEvent("system", "recurring_scheduled", `Recurring booking scheduled for ${next} · ${slot}`, { status: "scheduled" })],
  } as unknown as Record<string, unknown>);

  try {
    await insert("notifications", {
      id: uid("ntf"),
      type: "recurring_booking_scheduled",
      title: "Next recurring booking is scheduled",
      message: `Your ${String(booking.serviceName ?? "service")} booking is scheduled for ${next} · ${slot}.`,
      userId,
      userName: String(booking.phone ?? "Customer"),
      phone: String(booking.phone ?? ""),
      platform: "Recurring booking",
      bookingId: created.id,
      readAt: null,
      createdAt: Date.now(),
    });
  } catch {
    // Non-fatal: the booking itself is already scheduled.
  }
  return created.id;
}
