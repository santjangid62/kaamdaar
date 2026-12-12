import { NextResponse } from "next/server";
import { isAuthed, getAdminSession } from "../../../../lib/admin/auth";
import { hasPermission } from "../../../../lib/admin/permissions";
import { count, upsertPostalLocations, usingMongo } from "../../../../server/db";

export const maxDuration = 60;

type PostalRow = Record<string, unknown>;

function validateRows(input: unknown): PostalRow[] | null {
  if (!Array.isArray(input) || input.length < 1 || input.length > 300) return null;
  const seen = new Set<string>();
  const allowed = new Set([
    "id", "state", "district", "locality", "pinCode", "coordinateStatus",
    "officeType", "deliveryStatus", "circleName", "regionName", "divisionName",
    "latitude", "longitude", "location",
  ]);
  const rows: PostalRow[] = [];
  for (const value of input) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const row = value as PostalRow;
    if (Object.keys(row).some((key) => !allowed.has(key))) return null;
    if (typeof row.id !== "string" || !row.id || row.id.length > 100 || seen.has(row.id)) return null;
    seen.add(row.id);
    if (typeof row.pinCode !== "string" || !/^\d{6}$/.test(row.pinCode)) return null;
    if ((row.state !== null && row.state !== undefined && typeof row.state !== "string") || (row.district !== null && row.district !== undefined && typeof row.district !== "string") || typeof row.locality !== "string") return null;
    const status = row.coordinateStatus;
    if (status !== "in_bounds" && status !== "missing" && status !== "outside_india" && status !== "swapped" && status !== undefined) return null;
    if (status === "in_bounds") {
      const lat = Number(row.latitude);
      const lng = Number(row.longitude);
      const point = row.location as { type?: unknown; coordinates?: unknown } | undefined;
      if (!Number.isFinite(lat) || lat < 6.5 || lat > 37.6 || !Number.isFinite(lng) || lng < 68 || lng > 97.5) return null;
      if (point?.type !== "Point" || !Array.isArray(point.coordinates) || point.coordinates.length !== 2 ||
          Number(point.coordinates[0]) !== lng || Number(point.coordinates[1]) !== lat) return null;
    } else if (row.location !== undefined) {
      return null;
    }
    rows.push(row);
  }
  return rows;
}

export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "settings")) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  if (!usingMongo()) return NextResponse.json({ error: "Production MongoDB is not configured" }, { status: 503 });
  return NextResponse.json({ collection: "postalLocations", count: await count("postalLocations"), batchSize: 300 });
}

export async function POST(request: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "settings")) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  if (!usingMongo()) return NextResponse.json({ error: "Production MongoDB is not configured" }, { status: 503 });
  let body: { rows?: unknown };
  try { body = await request.json() as { rows?: unknown }; }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
  const rows = validateRows(body.rows);
  if (!rows) return NextResponse.json({ error: "Invalid batch. Send 1–300 unique, valid postal records." }, { status: 422 });
  try {
    const result = await upsertPostalLocations(rows);
    const total = await count("postalLocations");
    return NextResponse.json({ accepted: rows.length, ...result, total });
  } catch (error) {
    console.error("[postal-import] batch failed", error);
    return NextResponse.json({ error: "Batch import failed; retrying the same batch is safe." }, { status: 500 });
  }
}
