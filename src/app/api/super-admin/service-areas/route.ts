/** Super Admin service-area management API (list + create). */
import { NextResponse } from "next/server";
import { all, insert, ready } from "../../../../server/db";
import { isSuperAuthed } from "../../../../lib/super-admin/auth";
import { clearServiceAreaCache } from "../../../../server/service-areas";

function cleanArea(body: Record<string, unknown>): { ok: true; clean: Record<string, unknown> } | { ok: false; error: string } {
  const clean: Record<string, unknown> = {};
  for (const key of ["country", "state", "district", "city", "locality", "pincode", "note"] as const) {
    if (typeof body[key] === "string") clean[key] = body[key].trim().slice(0, 120);
  }
  if (!clean.country) clean.country = "India";
  if (!clean.state) return { ok: false, error: "State is required" };
  for (const key of ["lat", "lng", "radiusKm"] as const) {
    if (body[key] !== undefined && body[key] !== "") {
      const n = Number(body[key]);
      if (!Number.isFinite(n)) return { ok: false, error: `${key} must be a number` };
      clean[key] = n;
    }
  }
  if (clean.lat !== undefined && Math.abs(Number(clean.lat)) > 90) return { ok: false, error: "Latitude is out of range" };
  if (clean.lng !== undefined && Math.abs(Number(clean.lng)) > 180) return { ok: false, error: "Longitude is out of range" };
  if (!clean.radiusKm) clean.radiusKm = 50;
  clean.active = body.active === undefined ? true : body.active === true || body.active === "true";
  return { ok: true, clean };
}

export async function GET() {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const rows = await all("serviceAreas");
  return NextResponse.json({ rows });
}

export async function POST(req: Request) {
  if (!(await isSuperAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; } catch { return NextResponse.json({ error: "Invalid body" }, { status: 400 }); }
  const result = cleanArea(body);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 422 });
  const row = await insert("serviceAreas", result.clean);
  clearServiceAreaCache();
  return NextResponse.json({ row }, { status: 201 });
}
