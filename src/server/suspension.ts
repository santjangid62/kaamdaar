/**
 * Temporary customer suspension for repeated booking cancellations.
 *
 * A customer who cancels more than three of their own bookings is suspended
 * for 15 days. The suspension lifts itself when the period ends, and an Admin
 * or Super Admin can lift it early. Unsuspending resets the cancellation
 * counter so the customer starts fresh.
 *
 * Customers blocked under the old permanent-block rule are moved to the same
 * 15-day suspension so they can also ask Admin for reactivation.
 */
import { all, get, insert, patch, uid } from "./db";
import type { Booking, User } from "../lib/types";

export const CANCELLATIONS_BEFORE_SUSPENSION = 3;
export const SUSPENSION_DAYS = 15;
export const SUSPENSION_MS = SUSPENSION_DAYS * 24 * 60 * 60 * 1000;

export type CustomerAccount = User & {
  id: string;
  blockedAt?: number | null;
  blockedReason?: string | null;
};

/** True while a suspension is still in force. */
export function isSuspended(user: Pick<CustomerAccount, "status" | "suspendedUntil">): boolean {
  return user.status === "suspended" && Number(user.suspendedUntil ?? 0) > Date.now();
}

/**
 * Lift an expired suspension and return the current account row. Callers use
 * the returned row so an account becomes active again automatically after the
 * 15-day period without waiting for any Admin action.
 */
export async function refreshAccountStatus(user: CustomerAccount): Promise<CustomerAccount> {
  if (user.status !== "suspended") return user;
  if (Number(user.suspendedUntil ?? 0) > Date.now()) return user;
  const updated = await patch<CustomerAccount>("users", user.id, {
    status: "active",
    suspendedAt: null,
    suspendedUntil: null,
    suspensionReason: null,
    unsuspendRequest: null,
    cancellationCount: 0,
  });
  return updated ?? { ...user, status: "active", suspendedUntil: null };
}

async function saveSuspensionNotification(user: CustomerAccount, cancellationCount: number, suspendedUntil: number, now: number) {
  const untilText = new Date(suspendedUntil).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  });
  try {
    await insert("notifications", {
      id: uid("ntf"),
      type: "customer_account_suspended",
      title: "Kaamdaar account temporarily suspended",
      message: `Your account is suspended for 15 days (until ${untilText}) because you cancelled more than three bookings. To request reactivation, open your dashboard and click "Unsuspend my account".`,
      userId: user.id,
      userName: [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.phone || "Customer",
      phone: user.phone || "",
      platform: "Account policy",
      readAt: null,
      createdAt: now,
      cancellationCount,
    });
  } catch (error) {
    console.error("[suspension] could not save suspension notification", error);
  }
}

/** Count one customer-initiated cancellation and suspend after the limit. */
export async function recordCustomerCancellation(userId: string): Promise<CustomerAccount | null> {
  const user = await get<CustomerAccount>("users", userId);
  if (!user) return null;
  const current = await refreshAccountStatus(user);
  if (current.status === "blocked" || current.status === "deleted") return current;
  const count = Number(current.cancellationCount ?? 0) + 1;
  if (count <= CANCELLATIONS_BEFORE_SUSPENSION) {
    const updated = await patch<CustomerAccount>("users", userId, { cancellationCount: count });
    return updated ?? { ...current, cancellationCount: count };
  }
  const now = Date.now();
  const suspendedUntil = now + SUSPENSION_MS;
  const reason = `Cancelled more than ${CANCELLATIONS_BEFORE_SUSPENSION} bookings (${count} customer cancellations)`;
  const updated = await patch<CustomerAccount>("users", userId, {
    status: "suspended",
    cancellationCount: count,
    suspendedAt: now,
    suspendedUntil,
    suspensionReason: reason,
    unsuspendRequest: null,
  });
  await saveSuspensionNotification(current, count, suspendedUntil, now);
  return updated ?? { ...current, status: "suspended", suspendedUntil };
}

/** Reactivate a suspended account and reset its cancellation counter. */
export async function unsuspendCustomer(userId: string): Promise<CustomerAccount | null> {
  const user = await get<CustomerAccount>("users", userId);
  if (!user) return null;
  const updated = await patch<CustomerAccount>("users", userId, {
    status: "active",
    suspendedAt: null,
    suspendedUntil: null,
    suspensionReason: null,
    unsuspendRequest: null,
    cancellationCount: 0,
  });
  return updated ?? { ...user, status: "active", suspendedUntil: null };
}

/* ── old permanent-block rule → 15-day suspension ───────────────── */

/** True for a customer blocked by the old rule after repeated cancellations. */
export function isLegacyCancellationBlock(user: Pick<CustomerAccount, "status" | "blockedReason">): boolean {
  return user.status === "blocked" && /cancel/i.test(String(user.blockedReason ?? ""));
}

async function convertLegacyBlockedCustomer(user: CustomerAccount, cancelledBookings?: number): Promise<CustomerAccount> {
  let cancelled = cancelledBookings;
  if (cancelled === undefined) {
    const bookings = await all<Booking>("bookings");
    cancelled = bookings.filter((b) => b.userId === user.id && b.status === "cancelled" && b.cancelledBy === "customer").length;
  }
  const count = Math.max(cancelled, CANCELLATIONS_BEFORE_SUSPENSION + 1);
  const now = Date.now();
  const suspendedUntil = now + SUSPENSION_MS;
  const updated = await patch<CustomerAccount>("users", user.id, {
    status: "suspended",
    cancellationCount: count,
    suspendedAt: now,
    suspendedUntil,
    suspensionReason: `Cancelled more than ${CANCELLATIONS_BEFORE_SUSPENSION} bookings (${count} customer cancellations)`,
    unsuspendRequest: null,
    blockedAt: null,
    blockedReason: null,
  });
  const account = updated ?? { ...user, status: "suspended" as const, cancellationCount: count, suspendedAt: now, suspendedUntil };
  await saveSuspensionNotification(account, count, suspendedUntil, now);
  return account;
}

/**
 * Move one old-rule blocked customer to a 15-day suspension. Any other blocked
 * or deleted account is returned unchanged, so manual Admin blocks stay blocked.
 */
export async function migrateLegacyBlockedIfNeeded(user: CustomerAccount): Promise<CustomerAccount> {
  if (!isLegacyCancellationBlock(user)) return user;
  return convertLegacyBlockedCustomer(user);
}

let legacyMigration: Promise<number> | null = null;

/**
 * Move every old-rule blocked customer to a 15-day suspension (runs once per
 * server process; the old rule no longer creates new blocked rows).
 */
export function migrateLegacyBlockedCustomers(): Promise<number> {
  if (!legacyMigration) {
    legacyMigration = (async () => {
      const [users, bookings] = await Promise.all([
        all<CustomerAccount>("users"),
        all<Booking>("bookings"),
      ]);
      const legacy = users.filter(isLegacyCancellationBlock);
      for (const user of legacy) {
        const count = bookings.filter((b) => b.userId === user.id && b.status === "cancelled" && b.cancelledBy === "customer").length;
        await convertLegacyBlockedCustomer(user, count);
      }
      return legacy.length;
    })().catch((error) => {
      legacyMigration = null;
      throw error;
    });
  }
  return legacyMigration;
}
