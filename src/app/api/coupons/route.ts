/** GET /api/coupons?serviceId=&serviceIds=a,b&categoryId=&amount= — applicable active coupons. */
import { NextResponse } from "next/server";
import { applicableCoupons } from "../../../server/coupons";
import { getServices } from "../../../server/catalog";
import { gstConfig } from "../../../server/settings";

export const instant = false;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const amount = Math.max(0, Number(url.searchParams.get("amount") ?? 0));
  const ids = [
    ...url.searchParams.getAll("serviceId"),
    ...String(url.searchParams.get("serviceIds") ?? "").split(","),
  ].map((s) => s.trim()).filter(Boolean);
  const categoryId = String(url.searchParams.get("categoryId") ?? "").trim();
  const categoryName = String(url.searchParams.get("category") ?? "").trim();
  const categoryIds = [categoryId].filter(Boolean);
  const categoryNames = [categoryName].filter(Boolean);
  if (ids.length) {
    const catalogue = await getServices(true);
    for (const id of ids) {
      const service = catalogue.find((s) => s.id === id);
      if (service) {
        if (service.category) categoryNames.push(service.category);
        if (service.categoryId) categoryIds.push(service.categoryId);
      }
    }
  }
  const coupons = await applicableCoupons({
    amount: Number.isFinite(amount) ? amount : 0,
    serviceIds: ids,
    categoryIds,
    categoryNames,
  });
  const gst = await gstConfig();
  return NextResponse.json({
    gst,
    coupons: coupons.map((c) => ({
      id: c.id, code: c.code, name: c.name ?? c.code, description: c.description ?? "",
      type: c.type, value: c.value, minOrder: c.minOrder ?? 0, maxDiscount: c.maxDiscount ?? 0,
      validTo: c.validTo ?? "", discount: c.discount,
    })),
  }, { headers: { "Cache-Control": "no-store" } });
}
