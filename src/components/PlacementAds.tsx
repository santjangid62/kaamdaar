"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AdCard, { type WebAd } from "./AdCard";

/** Shows active admin-managed ads for a given placement. */
export default function PlacementAds({ placement }: { placement: string }) {
  const [ads, setAds] = useState<WebAd[]>([]);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/ads?placement=${encodeURIComponent(placement)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.ads)) setAds(data.ads);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [placement]);

  if (ads.length === 0) return null;

  return (
    <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {ads.map((ad) => (
        <Link
          key={ad.id}
          href={`/services${ad.couponCode ? `?coupon=${encodeURIComponent(ad.couponCode)}` : ""}`}
          className="block overflow-hidden rounded-2xl transition hover:-translate-y-0.5"
        >
          <AdCard ad={ad} />
        </Link>
      ))}
    </div>
  );
}
