import { NextResponse } from "next/server";
import { all, insert, patch, ready } from "../../../../../server/db";
import { isAuthed } from "../../../../../lib/admin/auth";

type PolygonBoundary = { type: "Polygon"; coordinates: number[][][] };

function validPolygon(value: unknown): value is PolygonBoundary {
  if (!value || typeof value !== "object") return false;
  const polygon = value as Partial<PolygonBoundary>;
  if (polygon.type !== "Polygon" || !Array.isArray(polygon.coordinates) || !polygon.coordinates.length) return false;
  return polygon.coordinates.every((ring) => {
    if (!Array.isArray(ring) || ring.length < 4) return false;
    const valid = ring.every((point) => Array.isArray(point) && point.length === 2 &&
      Number.isFinite(point[0]) && Number.isFinite(point[1]) &&
      point[0] >= -180 && point[0] <= 180 && point[1] >= -90 && point[1] <= 90);
    if (!valid) return false;
    const first = ring[0];
    const last = ring[ring.length - 1];
    return first[0] === last[0] && first[1] === last[1];
  });
}

export async function GET() {
  await ready();
  if (!await isAuthed()) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  const serviceAreas = await all("serviceAreas");
  return NextResponse.json({ serviceAreas });
}

export async function POST(req: Request) {
  await ready();
  if (!await isAuthed()) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  let body: { name?: string; boundary?: unknown; supportedServices?: string[]; isActive?: boolean };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
  const name = String(body.name ?? "").trim();
  if (!name || name.length > 100) return NextResponse.json({ error: "A service-area name (1–100 characters) is required" }, { status: 422 });
  if (!validPolygon(body.boundary)) return NextResponse.json({ error: "A valid closed GeoJSON Polygon is required. Coordinates must be [longitude, latitude]." }, { status: 422 });
  const row = await insert("serviceAreas", {
    name,
    boundary: body.boundary,
    supportedServices: Array.isArray(body.supportedServices) ? [...new Set(body.supportedServices.filter((x) => typeof x === "string" && x.trim()))] : [],
    isActive: body.isActive === true,
    createdBy: "admin",
    createdAt: Date.now(),
  });
  return NextResponse.json({ serviceArea: row }, { status: 201 });
}

export async function PATCH(req: Request) {
  await ready();
  if (!await isAuthed()) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  let body: { id?: string; isActive?: boolean; name?: string; supportedServices?: string[] };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
  if (!body.id || typeof body.isActive !== "boolean") return NextResponse.json({ error: "id and isActive are required" }, { status: 422 });
  const updated = await patch("serviceAreas", body.id, {
    isActive: body.isActive,
    ...(typeof body.name === "string" ? { name: body.name.trim().slice(0, 100) } : {}),
    ...(Array.isArray(body.supportedServices) ? { supportedServices: [...new Set(body.supportedServices.filter((x) => typeof x === "string" && x.trim()))] } : {}),
  });
  if (!updated) return NextResponse.json({ error: "Service area not found" }, { status: 404 });
  return NextResponse.json({ serviceArea: updated });
}
