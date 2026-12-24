/**
 * POST /api/super-admin/customers/:id/status — Super Admin can activate,
 * suspend or block any customer account.
 */
import { NextResponse } from "next/server";
import { get, insert, patch, ready, uid } from "../../../../../../server/db";
import { isSuperAuthed } from "../../../../../../lib/super-admin/auth";
import { recordAudit } from "../../../../../../server/audit";
import { unsuspendCustomer, type CustomerAccount } from "../../../../../../server/suspension";
import type { User } from "../../../../../../lib/types";

const ALLOWED = ["active", "suspended", "blocked"] as const;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { id } = await ctx.params;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const status = String(body.status ?? "").toLowerCase();
  if (!(ALLOWED as readonly string[]).includes(status)) {
    return NextResponse.json({ error: "Status must be active, suspended or blocked" }, { status: 422 });
  }

  const user = await get<User>("users", id);
  if (!user) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.phone || "Customer";
  const now = Date.now();

  if (status === "active") {
    const updated = await unsuspendCustomer(id);
    if (!updated) return NextResponse.json({ error: "Could not activate customer" }, { status: 500 });
    const account = updated as CustomerAccount;
    await insert("notifications", {
      id: uid("ntf"),
      type: "customer_account_unblocked",
      title: "Your Kaamdaar account is active again",
      message: "Your account has been reactivated by the Super Admin. You can now sign in and book services again.",
      userId: account.id,
      userName: name,
      phone: account.phone,
      platform: "Super Admin account review",
      readAt: null,
      createdAt: now,
    });
  } else {
    const reason = String(body.reason ?? "").trim().slice(0, 200)
      || (status === "suspended" ? "Suspended by Super Admin" : "Blocked by Super Admin");
    const changes: Record<string, unknown> = { status, updatedAt: now };
    if (status === "suspended") {
      changes.suspendedAt = now;
      changes.suspendedUntil = now + 15 * 24 * 60 * 60 * 1000;
      changes.suspensionReason = reason;
    } else {
      changes.blockedAt = now;
      changes.blockReason = reason;
    }
    await patch("users", id, changes);
    await insert("notifications", {
      id: uid("ntf"),
      type: status === "suspended" ? "customer_account_suspended" : "customer_account_blocked",
      title: status === "suspended" ? "Your Kaamdaar account is suspended" : "Your Kaamdaar account is blocked",
      message: status === "suspended"
        ? `Your account is suspended for 15 days. Reason: ${reason}. You can request an unsuspend from the app later.`
        : `Your account is blocked. Reason: ${reason}. Contact support for help.`,
      userId: user.id,
      userName: name,
      phone: user.phone,
      platform: "Super Admin account review",
      readAt: null,
      createdAt: now,
    });
  }

  await recordAudit({
    actor: "super_admin",
    action: "status_changed",
    module: "Customers",
    title: `Customer account marked ${status}`,
    description: `${name} (${user.phone}) → ${status} by Super Admin`,
    reference: id,
    severity: status === "active" ? "success" : "warning",
  });

  return NextResponse.json({ ok: true, status });
}
