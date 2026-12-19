/** Super Admin service-area update/delete API. */
import { NextResponse } from "next/server";
import { get, patch, ready, remove } from "../../../../../server/db";
import { isSuperAuthed } from "../../../../../lib/super-admin/auth";
import { clearServiceAreaCache } from "../../../../../server/service-areas";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { id } = await ctx.params;
  const existing = await get("serviceAreas", id);
  if (!existing) return NextResponse.json({ error: "Service area not found" }, { status: 404 });
  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }
  const changes: Record<string, unknown> = {};
  for (const key of ["country", "state", "district", "city", "locality", "pincode", "note"] as const) {
    if (typeof body[key] === "string") changes[key] = body[key].trim().slice(0, 120);
  }
  for (const key of ["lat", "lng", "radiusKm"] as const) {
    if (body[key] !== undefined && body[key] !== "") {
      const n = Number(body[key]);
      if (!Number.isFinite(n)) return NextResponse.json({ error: `${key} must be a number` }, { status: 422 });
      changes[key] = n;
    }
  }
  if (body.active !== undefined) changes.active = body.active === true || body.active === "true";
  const row = await patch("serviceAreas", id, changes);
  clearServiceAreaCache();
  return NextResponse.json({ row });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { id } = await ctx.params;
  const ok = await remove("serviceAreas", id);
  if (!ok) return NextResponse.json({ error: "Service area not found" }, { status: 404 });
  clearServiceAreaCache();
  return NextResponse.json({ ok: true });
}
