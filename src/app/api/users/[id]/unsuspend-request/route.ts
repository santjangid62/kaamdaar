/**
 * POST /api/users/:id/unsuspend-request — a suspended customer asks Admin to
 * reactivate the account. The request is saved on the account, shown in the
 * Admin and Super Admin panels, and emailed to the Admin address when email
 * sending is configured.
 */
import { NextResponse } from "next/server";
import { get, insert, patch, ready, uid } from "../../../../../server/db";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import { isSuspended, migrateLegacyBlockedIfNeeded, refreshAccountStatus, type CustomerAccount } from "../../../../../server/suspension";
import { recordAudit } from "../../../../../server/audit";
import { checkRateLimit } from "../../../../../server/security";
import { safeUser } from "../../../../../server/public-data";
import type { User } from "../../../../../lib/types";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Please sign in first" }, { status: 401 });
  const { id } = await ctx.params;
  if (identity.role !== "customer" || identity.accountId !== id) {
    return NextResponse.json({ error: "You can only request reactivation for your own account" }, { status: 403 });
  }
  const limit = checkRateLimit(`unsuspend:${id}`, 10, 60 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  const user = await get<CustomerAccount>("users", id);
  if (!user) return NextResponse.json({ error: "Customer account not found" }, { status: 404 });
  const account = await refreshAccountStatus(await migrateLegacyBlockedIfNeeded(user));
  if (!isSuspended(account)) {
    return NextResponse.json({ error: "This account is not suspended" }, { status: 409 });
  }
  if (account.unsuspendRequest?.status === "pending") {
    return NextResponse.json({ ok: true, alreadyRequested: true, user: safeUser(account as User & Record<string, unknown>) });
  }

  const now = Date.now();
  const updated = await patch<CustomerAccount>("users", account.id, {
    unsuspendRequest: { requestedAt: now, status: "pending" },
  });
  const name = [account.firstName, account.lastName].filter(Boolean).join(" ").trim() || account.phone || "Customer";
  await insert("notifications", {
    id: uid("ntf"),
    type: "customer_unsuspend_requested",
    title: "Unsuspend request sent to Admin",
    message: "Your reactivation request has been sent to Kaamdaar Admin. You will be able to book again as soon as Admin verifies and reactivates your account.",
    userId: account.id,
    userName: name,
    phone: account.phone,
    platform: "Account review",
    readAt: null,
    createdAt: now,
  });

  const untilText = account.suspendedUntil
    ? new Date(account.suspendedUntil).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
    : "N/A";
  let emailSent = false;
  let emailStatus = "Email service is not configured; the request is visible in the Admin and Super Admin panels.";
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  const to = (process.env.ADMIN_EMAIL || "admin@kaamdaar.com").trim();
  if (apiKey && from && to) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [to],
          subject: `Unsuspend request from ${name}`,
          html: `<p>${escapeHtml(name)} (${escapeHtml(account.phone || "")}) has requested reactivation of their suspended Kaamdaar account.</p>
            <p>Reason for suspension: ${escapeHtml(String(account.suspensionReason ?? "Repeated booking cancellations"))}<br/>
            Suspended until: ${escapeHtml(untilText)}<br/>
            Cancelled bookings: ${Number(account.cancellationCount ?? 0)}</p>
            <p>Open the Admin panel → Suspended Accounts to verify and unsuspend the account.</p>`,
        }),
      });
      if (response.ok) {
        emailSent = true;
        emailStatus = "Your request has been emailed to Admin.";
      } else {
        emailStatus = "Your request has been saved for Admin review.";
      }
    } catch {
      emailStatus = "Your request has been saved for Admin review.";
    }
  }

  try {
    await recordAudit({
      actor: "customer",
      action: "created",
      module: "Customers",
      title: "Customer requested account unsuspend",
      description: `${name} (${account.phone}); emailSent=${emailSent}`,
      reference: account.id,
      severity: "warning",
    });
  } catch (error) {
    console.error("[audit] unsuspend request log could not be saved", error);
  }

  const finalUser = updated ?? account;
  return NextResponse.json({ ok: true, emailSent, emailStatus, user: safeUser(finalUser as User & Record<string, unknown>) });
}
