"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Ad = { id: string; title: string; description?: string; image?: string; couponCode?: string };

/** Shows active admin-managed coupon ads for a given placement. */
export default function PlacementAds({ placement }: { placement: string }) {
  const [ads, setAds] = useState<Ad[]>([]);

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
          className="card flex items-center justify-between gap-3 border-amber-200 bg-gradient-to-r from-amber-50 to-white p-4 transition hover:-translate-y-0.5"
        >
          <div className="min-w-0">
            <p className="text-sm font-normal text-navy">{ad.title}</p>
            {ad.description && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{ad.description}</p>}
          </div>
          {ad.couponCode && (
            <span className="shrink-0 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-normal text-amber-800">
              {ad.couponCode}
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}
