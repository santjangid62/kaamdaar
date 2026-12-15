/** POST /api/super-admin/customers/:id/unsuspend — Super Admin reactivates a suspended customer. */
import { NextResponse } from "next/server";
import { insert, ready, uid } from "../../../../../../server/db";
import { isSuperAuthed } from "../../../../../../lib/super-admin/auth";
import { recordAudit } from "../../../../../../server/audit";
import { unsuspendCustomer, type CustomerAccount } from "../../../../../../server/suspension";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { id } = await ctx.params;
  const updated = await unsuspendCustomer(id);
  if (!updated) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  const account = updated as CustomerAccount;
  const name = [account.firstName, account.lastName].filter(Boolean).join(" ").trim() || account.phone || "Customer";
  await insert("notifications", {
    id: uid("ntf"),
    type: "customer_account_unblocked",
    title: "Your Kaamdaar account is active again",
    message: "Your account has been verified and unsuspended by the Super Admin. You can now sign in and book services again.",
    userId: account.id,
    userName: name,
    phone: account.phone,
    platform: "Super Admin account review",
    readAt: null,
    createdAt: Date.now(),
  });
  await recordAudit({
    actor: "super_admin",
    action: "status_changed",
    module: "Customers",
    title: "Customer account unsuspended",
    description: `${name} (${account.phone}) reactivated by Super Admin`,
    reference: account.id,
    severity: "success",
  });
  return NextResponse.json({ ok: true, user: updated });
}
