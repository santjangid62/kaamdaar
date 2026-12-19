/** GET /api/ads[?placement=customer-home] — active coupon advertisements for a placement. */
import { NextResponse } from "next/server";
import { activeAds } from "../../../server/coupons";

export const instant = false;

export async function GET(req: Request) {
  const placement = new URL(req.url).searchParams.get("placement") ?? undefined;
  const ads = await activeAds(placement);
  return NextResponse.json({
    ads: ads.map((ad) => ({
      id: ad.id, title: ad.title, description: ad.description ?? "", image: ad.image ?? "",
      placement: ad.placement, couponCode: ad.couponCode ?? "", startDate: ad.startDate ?? "",
      endDate: ad.endDate ?? "",
    })),
  }, { headers: { "Cache-Control": "no-store" } });
}
