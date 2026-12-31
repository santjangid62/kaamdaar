"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Service } from "../lib/types";
import { useCatLabel, useLang, useServiceLabels } from "../lib/i18n";
import { serviceVectorImage } from "../lib/vector-images";
import { useApp } from "./AppProvider";

/** Breadcrumb + service hero card (media, badges, H1, tagline), translated. */
export default function ServiceDetailHeader({
  service,
  tier = "regular",
}: {
  service: Service;
  /** Premium shows the branded Premium rate instead of the base rate. */
  tier?: "regular" | "premium";
}) {
  const { s, lang } = useLang();
  const labels = useServiceLabels();
  const { providers } = useApp();
  const cat = useCatLabel();
  const { name, tagline } = labels(service);
  const onlineCount = providers.filter(
    (p) => p.verified === true && p.availabilityStatus === "available" && !p.activeBookingId && (p.services ?? []).includes(service.id),
  ).length;

  return (
    <div>
      <nav className="mb-5 flex flex-wrap items-center gap-1.5 text-sm text-[#334155]">
        <Link href="/" className="transition hover:text-primary">
          {s.detail.home}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link href="/services" className="transition hover:text-primary">
          {s.detail.servicesCrumb}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="font-medium text-navy">{name}</span>
      </nav>

      <div className="overflow-hidden rounded-3xl border border-[#C9D9EC] bg-white shadow-[0_4px_16px_rgba(0,28,60,0.05)]">
        <div className="relative h-56 w-full overflow-hidden bg-sky sm:h-72">
          <img
            src={serviceVectorImage(service)}
            alt={name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain p-6 sm:p-8"
          />
        </div>

        <div className="flex flex-col gap-3 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-provider-card-alt px-3 py-1 text-xs font-semibold uppercase tracking-wide text-provider-green-dark">
                {onlineCount || 5}+ {lang === "hi" ? "वेरिफाइड प्रो ऑनलाइन" : "verified pros online"}
              </span>
              <span className="rounded-full bg-sky px-3 py-1 text-xs font-semibold uppercase tracking-wide text-primary">
                {cat(service.category)}
              </span>
              {tier === "premium" && (
                <span className="rounded-full bg-softorange px-3 py-1 text-xs font-semibold uppercase tracking-wide text-flame-deep">
                  {s.services.premiumService} · ₹{service.premiumPrice}
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-navy">
              <span className="text-amber-hover">★</span> 4.9
              <span className="font-normal text-[#334155]">({s.detail.reviewsCount})</span>
            </span>
          </div>

          <h1 className="text-2xl font-bold leading-tight tracking-tight text-navy sm:text-[32px] sm:leading-10">
            {name}
          </h1>
          <p className="max-w-3xl text-sm leading-6 text-[#334155] sm:text-base">{tagline}</p>
        </div>
      </div>
    </div>
  );
}
