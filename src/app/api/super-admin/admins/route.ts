import { NextResponse } from "next/server";
import { all, insert, ready } from "../../../../server/db";
import { isSuperAuthed } from "../../../../lib/super-admin/auth";
import { hashPassword } from "../../../../lib/admin/password";
import { recordAudit } from "../../../../server/audit";

export async function GET() {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const rows = await all<Record<string, unknown>>("adminUsers");
  const safe = rows.map(({ passwordHash, ...rest }) => rest);
  return NextResponse.json({ rows: safe, total: safe.length });
}

export async function POST(req: Request) {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const phone = String(body.phone ?? "").trim();
  const password = String(body.password ?? "");
  const role = String(body.role ?? "Operations");
  const status = String(body.status ?? "Active");
  const permissions = Array.isArray(body.permissions) ? body.permissions.map(String) : (typeof body.permissions === "string" ? body.permissions.split(",").map((s) => s.trim()).filter(Boolean) : []);
  if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  if (!/^[^ @]+@[^ @]+\.[^ @]{2,}$/.test(email)) return NextResponse.json({ error: "Valid email is required" }, { status: 400 });
  if (password.length < 6) return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
  const existing = await all<{ email: string }>("adminUsers");
  if (existing.some((r) => String(r.email).toLowerCase() === email)) {
    return NextResponse.json({ error: "An admin with this email already exists" }, { status: 409 });
  }
  const row = await insert("adminUsers", {
    name,
    email,
    phone,
    role,
    status,
    permissions,
    passwordHash: hashPassword(password),
    lastSeen: "",
  });
  const { passwordHash, ...safe } = row as Record<string, unknown>;
  void passwordHash;
  await recordAudit({ action: "created", module: "adminUsers", title: "Admin user created", description: `${name} (${email}) — ${role}`, reference: String(row.id), severity: "success" });
  return NextResponse.json({ row: safe }, { status: 201 });
}