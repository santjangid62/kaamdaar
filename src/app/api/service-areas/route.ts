/**
 * GET /api/service-areas[?lat=&lng=&city=&state=&district=&pincode=&area=]
 * Returns the active service areas and whether the given location is serviceable.
 */
import { NextResponse } from "next/server";
import { getServiceAreas, isPointServiceable, SERVICE_UNAVAILABLE_MESSAGE } from "../../../server/service-areas";

export const instant = false;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const latRaw = url.searchParams.get("lat");
  const lngRaw = url.searchParams.get("lng");
  const city = url.searchParams.get("city") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const district = url.searchParams.get("district") ?? "";
  const pincode = url.searchParams.get("pincode") ?? "";
  const area = url.searchParams.get("area") ?? url.searchParams.get("locality") ?? "";
  const hasLocation = latRaw !== null && lngRaw !== null && Number.isFinite(Number(latRaw)) && Number.isFinite(Number(lngRaw));
  const hasText = Boolean(city || state || district || pincode || area);
  const areas = await getServiceAreas();
  const publicAreas = areas.map((a) => ({
    id: a.id, country: a.country ?? "", state: a.state ?? "", district: a.district ?? "",
    city: a.city ?? "", locality: a.locality ?? "", pincode: a.pincode ?? "",
    lat: a.lat ?? null, lng: a.lng ?? null, radiusKm: a.radiusKm ?? 50,
  }));
  if (!hasLocation && !hasText) {
    return NextResponse.json({ areas: publicAreas }, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } });
  }
  const available = await isPointServiceable({
    lat: hasLocation ? Number(latRaw) : undefined,
    lng: hasLocation ? Number(lngRaw) : undefined,
    city, state, district, pincode, area,
  });
  return NextResponse.json({
    available,
    message: available ? "" : SERVICE_UNAVAILABLE_MESSAGE,
    areas: publicAreas,
  }, { headers: { "Cache-Control": "no-store" } });
}
