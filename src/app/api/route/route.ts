import { NextResponse } from "next/server";

function coordinate(value: string | null): number | null {
  if (value == null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** OSRM-compatible route proxy. Set OSRM_BASE_URL to a self-hosted OSRM endpoint in production. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const startLat = coordinate(params.get("startLat"));
  const startLng = coordinate(params.get("startLng"));
  const endLat = coordinate(params.get("endLat"));
  const endLng = coordinate(params.get("endLng"));
  if ([startLat, startLng, endLat, endLng].some((v) => v == null) ||
      Math.abs(startLat!) > 90 || Math.abs(endLat!) > 90 ||
      Math.abs(startLng!) > 180 || Math.abs(endLng!) > 180) {
    return NextResponse.json({ error: "Four valid route coordinates are required" }, { status: 422 });
  }

  const base = (process.env.OSRM_BASE_URL || "https://router.project-osrm.org").replace(/\/+$/, "");
  const endpoint = new URL(
    `${base}/route/v1/driving/${startLng},${startLat};${endLng},${endLat}`,
  );
  endpoint.searchParams.set("overview", "full");
  endpoint.searchParams.set("geometries", "geojson");
  endpoint.searchParams.set("steps", "true");

  try {
    const response = await fetch(endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return NextResponse.json({ error: `Routing engine returned ${response.status}` }, { status: 502 });
    }
    const payload = await response.json();
    return NextResponse.json(payload, { headers: { "Cache-Control": "private, max-age=15" } });
  } catch {
    return NextResponse.json({ error: "Routing engine is temporarily unavailable" }, { status: 502 });
  }
}
