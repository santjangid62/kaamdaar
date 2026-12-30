/** GET /api/ads[?placement=customer-home] — active coupon advertisements for a placement. */
import { NextResponse } from "next/server";
import { activeAds } from "../../../server/coupons";

export const instant = false;

function adTypeOf(ad: { adType?: string; image?: string; video?: string; images?: string[] }): string {
  const declared = String(ad.adType ?? "").trim().toLowerCase();
  if (declared === "image" || declared === "gif" || declared === "carousel" || declared === "video") return declared;
  if (ad.video) return "video";
  if (Array.isArray(ad.images) && ad.images.length > 1) return "carousel";
  if (/\.gif(\?|$)/i.test(ad.image ?? "")) return "gif";
  return "image";
}

export async function GET(req: Request) {
  const placement = new URL(req.url).searchParams.get("placement") ?? undefined;
  const ads = await activeAds(placement);
  return NextResponse.json({
    ads: ads.map((ad) => {
      const images = Array.isArray(ad.images)
        ? ad.images.map((value) => String(value ?? "").trim()).filter(Boolean)
        : [];
      return {
        id: ad.id, title: ad.title, description: ad.description ?? "", image: ad.image ?? "",
        adType: adTypeOf(ad), images, video: ad.video ?? "",
        placement: ad.placement, couponCode: ad.couponCode ?? "", startDate: ad.startDate ?? "",
        endDate: ad.endDate ?? "",
      };
    }),
  }, { headers: { "Cache-Control": "no-store" } });
}
