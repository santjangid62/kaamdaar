import { NextResponse } from "next/server";
import { insert, ready, uid } from "../../../../../../server/db";
import { isAuthed, getAdminSession } from "../../../../../../lib/admin/auth";
import { hasPermission } from "../../../../../../lib/admin/permissions";
import { recordAudit } from "../../../../../../server/audit";
import { unsuspendCustomer, type CustomerAccount } from "../../../../../../server/suspension";
import { get } from "../../../../../../server/db";
import type { User } from "../../../../../../lib/types";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "customers")) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  await ready();
  const { id } = await ctx.params;
  const user = await get<User>("users", id);
  if (!user) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  if (user.status !== "blocked" && user.status !== "suspended") {
    return NextResponse.json({ error: "Customer account is not blocked or suspended" }, { status: 409 });
  }

  // Reactivating a suspended account makes it active right away and resets
  // the cancellation counter; unblocking a blocked account restores access.
  const wasSuspended = user.status === "suspended";
  const updated = await unsuspendCustomer(id);
  if (!updated) return NextResponse.json({ error: "Could not reactivate customer" }, { status: 500 });

  const account = updated as CustomerAccount;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "Customer";
  const now = Date.now();
  await insert("notifications", {
    id: uid("ntf"), type: "customer_account_unblocked",
    title: "Your Kaamdaar account is active again",
    message: wasSuspended
      ? "Your account has been verified and unsuspended by Kaamdaar Admin. You can now sign in and book services again."
      : "Your account has been unblocked by Kaamdaar Admin. You can now sign in and book services again.",
    userId: user.id, userName: name, phone: user.phone, platform: "Admin account review",
    readAt: null, createdAt: now,
  });

  let emailSent = false;
  let emailStatus = account.email ? "Email service is not configured; in-app notification was saved." : "Customer has no email address; in-app notification was saved.";
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (account.email && apiKey && from) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [account.email],
          subject: wasSuspended ? "Your Kaamdaar account has been unsuspended" : "Your Kaamdaar account has been unblocked",
          html: `<p>Hello ${escapeHtml(name)},</p><p>Your Kaamdaar account has been reviewed and ${wasSuspended ? "unsuspended" : "unblocked"} by our Admin team. You can now sign in using your registered mobile number and book services again.</p><p>Thank you,<br/>Kaamdaar Support</p>`,
        }),
      });
      if (response.ok) {
        emailSent = true;
        emailStatus = wasSuspended ? "Unsuspend confirmation email sent." : "Unblock confirmation email sent.";
      } else {
        emailStatus = `Email provider returned HTTP ${response.status}; in-app notification was saved.`;
      }
    } catch {
      emailStatus = "Email could not be sent; in-app notification was saved.";
    }
  }

  await recordAudit({
    actor: "admin", action: "status_changed", module: "Customers",
    title: wasSuspended ? "Customer account unsuspended" : "Customer account unblocked",
    description: `${name} (${user.phone}); emailSent=${emailSent}`,
    reference: user.id, severity: "success",
  });
  return NextResponse.json({ ok: true, emailSent, emailStatus, user: updated });
}
