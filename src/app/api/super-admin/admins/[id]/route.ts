import { NextResponse } from "next/server";
import { all, get, patch, remove, ready } from "../../../../../server/db";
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
  if (typeof body.name === "string") {
    const name = body.name.trim();
    if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
    changes.name = name;
  }
  if (typeof body.email === "string") {
    const email = body.email.trim().toLowerCase();
    if (!/^[^ @]+@[^ @]+\.[^ @]{2,}$/.test(email)) return NextResponse.json({ error: "Valid email is required" }, { status: 400 });
    const others = await all<{ id: string; email: string }>("adminUsers");
    if (others.some((r) => r.id !== id && String(r.email).toLowerCase() === email)) {
      return NextResponse.json({ error: "An admin with this email already exists" }, { status: 409 });
    }
    changes.email = email;
  }
  if (typeof body.phone === "string") changes.phone = body.phone.trim();
  if (typeof body.role === "string") changes.role = body.role;
  if (typeof body.status === "string") changes.status = body.status;
  if (Array.isArray(body.permissions)) changes.permissions = body.permissions.map(String);
  if (typeof body.permissions === "string") changes.permissions = body.permissions.split(",").map((s) => s.trim()).filter(Boolean);
  if (typeof body.password === "string" && body.password.length > 0) {
    if (body.password.length < 6) return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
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