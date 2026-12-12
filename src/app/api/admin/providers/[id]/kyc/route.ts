import { NextResponse } from "next/server";
import { get, patch, ready } from "../../../../../../server/db";
import { isAuthed, getAdminSession } from "../../../../../../lib/admin/auth";
import { hasPermission } from "../../../../../../lib/admin/permissions";
import { recordAudit } from "../../../../../../server/audit";
import type { Provider } from "../../../../../../lib/types";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "providers")) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  await ready();
  const { id } = await ctx.params;
  let body: { status?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }
  const status = body.status;
  if (status !== "Verified" && status !== "Rejected" && status !== "Pending") {
    return NextResponse.json({ error: "status must be Pending, Verified or Rejected" }, { status: 422 });
  }
  const provider = await get<Provider>("providers", id);
  if (!provider) return NextResponse.json({ error: "Provider not found" }, { status: 404 });
  const updated = await patch<Provider>("providers", id, {
    kycStatus: status,
    kycReviewedAt: Date.now(),
    verified: status === "Verified" ? true : provider.verified,
  });
  await recordAudit({
    actor: "admin", action: "status_changed", module: "Providers",
    title: `Provider KYC ${status}`,
    description: `${provider.name} (${provider.phone ?? id})`,
    reference: id, severity: status === "Verified" ? "success" : "warning",
  });
  return NextResponse.json({ ok: true, provider: updated });
}
