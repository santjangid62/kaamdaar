/**
 * Temporary customer suspension for repeated booking cancellations.
 *
 * A customer who cancels more than three of their own bookings is suspended
 * for 15 days. The suspension lifts itself when the period ends, and an Admin
 * or Super Admin can lift it early. Unsuspending resets the cancellation
 * counter so the customer starts fresh.
 */
import { get, patch, uid } from "./db";
import { insert } from "./db";
import type { User } from "../lib/types";

export const CANCELLATIONS_BEFORE_SUSPENSION = 3;
export const SUSPENSION_DAYS = 15;
export const SUSPENSION_MS = SUSPENSION_DAYS * 24 * 60 * 60 * 1000;

export type CustomerAccount = User & { id: string };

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
  const untilText = new Date(suspendedUntil).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  });
  try {
    await insert("notifications", {
      id: uid("ntf"),
      type: "customer_account_suspended",
      title: "Kaamdaar account temporarily suspended",
      message: `Your account is suspended for 15 days (until ${untilText}) because you cancelled more than three bookings. To request reactivation, open your dashboard and click "Unsuspend my account".`,
      userId: current.id,
      userName: [current.firstName, current.lastName].filter(Boolean).join(" ").trim() || current.phone || "Customer",
      phone: current.phone || "",
      platform: "Account policy",
      readAt: null,
      createdAt: now,
    });
  } catch (error) {
    console.error("[suspension] could not save suspension notification", error);
  }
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
