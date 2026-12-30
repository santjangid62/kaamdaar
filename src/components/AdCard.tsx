"use client";

/**
 * Admin-managed advertisement card for the customer website.
 * Renders the ad type chosen in the Admin panel: image, GIF, carousel or video.
 */
import { useEffect, useState } from "react";

export type WebAd = {
  id: string;
  title: string;
  description?: string;
  image?: string;
  adType?: string;
  images?: string[];
  video?: string;
  couponCode?: string;
};

function adTypeOf(ad: WebAd): "image" | "gif" | "carousel" | "video" {
  const declared = String(ad.adType ?? "").trim().toLowerCase();
  if (declared === "image" || declared === "gif" || declared === "carousel" || declared === "video") return declared;
  if (ad.video) return "video";
  const images = (ad.images ?? []).filter(Boolean);
  if (images.length > 1) return "carousel";
  if (/\.gif(\?|$)/i.test(ad.image ?? "")) return "gif";
  return "image";
}

function slidesOf(ad: WebAd): string[] {
  const list = (ad.images ?? []).map((value) => String(value ?? "").trim()).filter(Boolean);
  if (list.length > 0) return list;
  const single = String(ad.image ?? "").trim();
  return single ? [single] : [];
}

export default function AdCard({ ad }: { ad: WebAd }) {
  const [index, setIndex] = useState(0);
  const type = adTypeOf(ad);
  const slides = slidesOf(ad);

  useEffect(() => {
    if (type !== "carousel" || slides.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [type, slides.length]);

  const title = String(ad.title ?? "").trim();
  const description = String(ad.description ?? "").trim();
  const coupon = String(ad.couponCode ?? "").trim();
  const hasText = title.length > 0 || description.length > 0 || coupon.length > 0;
  const mediaBacked = type === "video" || slides.length > 0 || Boolean(String(ad.image ?? "").trim());

  // Text-only admin ads keep the old card style.
  if (!mediaBacked) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#C9D9EC] bg-white p-4 shadow-[0_4px_16px_rgba(0,28,60,0.05)]">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">{title}</p>
          {description && <p className="mt-1 line-clamp-2 text-xs text-[#5A687B]">{description}</p>}
        </div>
        {coupon && <span className="shrink-0 rounded-full bg-softorange px-3 py-1 text-xs font-semibold text-flame-deep">{coupon}</span>}
      </div>
    );
  }

  return (
    <div className="relative h-48 w-full overflow-hidden rounded-2xl border border-[#C9D9EC] bg-[#0E9F6E] shadow-[0_4px_16px_rgba(0,28,60,0.05)]">
      {type === "video" && String(ad.video ?? "").trim() ? (
        <video
          src={String(ad.video).trim()}
          poster={String(ad.image ?? "").trim() || undefined}
          autoPlay
          muted
          loop
          playsInline
          className="h-full w-full object-cover"
        />
      ) : type === "carousel" && slides.length > 1 ? (
        <>
          <div
            className="flex h-full w-full transition-transform duration-500 ease-out"
            style={{ transform: `translateX(-${index * 100}%)` }}
          >
            {slides.map((src) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={src} alt={title || "Offer"} className="h-full w-1/2 min-w-full flex-shrink-0 object-cover" />
            ))}
          </div>
          <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
            {slides.map((src, i) => (
              <button
                key={src}
                type="button"
                aria-label={`Slide ${i + 1}`}
                onClick={() => setIndex(i)}
                className={`h-1.5 rounded-full transition-all ${i === index ? "w-4 bg-white" : "w-1.5 bg-white/60"}`}
              />
            ))}
          </div>
        </>
      ) : slides.length > 0 ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={slides[0]} alt={title || "Offer"} className="h-full w-full object-cover" />
      ) : type === "video" ? (
        <div className="flex h-full w-full items-center justify-center text-4xl text-white">▶</div>
      ) : null}

      {hasText && (
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/80 to-transparent px-3 pb-2.5 pt-6">
          <div className="min-w-0">
            {title && <p className="truncate text-sm font-semibold text-white">{title}</p>}
            {description && <p className="truncate text-xs text-white/80">{description}</p>}
          </div>
          {coupon && <span className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#045B3A]">{coupon}</span>}
        </div>
      )}
    </div>
  );
}
