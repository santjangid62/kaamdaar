import { NextResponse } from "next/server";
import { get, patch, remove, ready } from "../../../../../server/db";
import { isSuperAuthed } from "../../../../../lib/super-admin/auth";
import { hashPassword } from "../../../../../lib/admin/password";
import { recordAudit } from "../../../../../server/audit";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { id } = await ctx.params;
  const existing = await get<Record<string, unknown>>("adminUsers", id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const changes: Record<string, unknown> = {};
  if (typeof body.name === "string") changes.name = body.name.trim();
  if (typeof body.email === "string") changes.email = body.email.trim().toLowerCase();
  if (typeof body.phone === "string") changes.phone = body.phone.trim();
  if (typeof body.role === "string") changes.role = body.role;
  if (typeof body.status === "string") changes.status = body.status;
  if (Array.isArray(body.permissions)) changes.permissions = body.permissions.map(String);
  if (typeof body.permissions === "string") changes.permissions = body.permissions.split(",").map((s) => s.trim()).filter(Boolean);
  if (typeof body.password === "string" && body.password.length >= 6) {
    changes.passwordHash = hashPassword(body.password);
  }
  const row = await patch("adminUsers", id, changes);
  const { passwordHash, ...safe } = (row ?? {}) as Record<string, unknown>;
  void passwordHash;
  await recordAudit({ action: "updated", module: "adminUsers", title: "Admin user updated", description: id, reference: id });
  return NextResponse.json({ row: safe });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { id } = await ctx.params;
  const ok = await remove("adminUsers", id);
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await recordAudit({ action: "deleted", module: "adminUsers", title: "Admin user deleted", description: id, reference: id, severity: "warning" });
  return NextResponse.json({ ok: true });
}