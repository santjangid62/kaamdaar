import Link from "next/link";
import Image from "next/image";
import type { Service } from "../lib/types";
import { Clock, IndianRupee, Users } from "lucide-react";
import { useApp } from "./AppProvider";
import { useEffect, useState } from "react";
import { useCatLabel, useLang, useServiceLabels } from "../lib/i18n";
import { FALLBACK_ICON, ICONS, SERVICE_ICONS, serviceTone } from "../lib/service-icons";

export default function ServiceCard({
  service,
  tier = "regular",
  availableCount: countProp,
}: {
  service: Service;
  /** Which rate the customer is browsing: the base rate or the Premium rate. */
  tier?: "regular" | "premium";
  /** Live count from the parent list; one batched call instead of one per card. */
  availableCount?: number;
}) {
  // static object lookup — admin icon, then id default, then generic tile
  const Icon =
    (service.icon ? ICONS[service.icon] : undefined) ??
    SERVICE_ICONS[service.id] ??
    FALLBACK_ICON;
  const { s } = useLang();
  const { providers } = useApp();
  const [availableCount, setAvailableCount] = useState(() => countProp ?? providers.filter((provider) =>
    provider.verified === true && provider.availabilityStatus === "available" &&
    !provider.activeBookingId && (provider.services ?? []).includes(service.id)
  ).length);

  useEffect(() => {
    if (countProp != null) {
      setAvailableCount(countProp);
      return;
    }
    let alive = true;
    const refresh = async () => {
      try {
        const tierQuery = tier === "premium" ? "&tier=premium" : "";
        const response = await fetch(`/api/providers?serviceIds=${encodeURIComponent(service.id)}${tierQuery}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json() as { serviceCounts?: Record<string, number> };
        const count = data.serviceCounts?.[service.id];
        if (alive && typeof count === "number") setAvailableCount(count);
      } catch {
        // Keep the last known live count when the network is unavailable.
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [service.id, countProp, tier]);
  const labels = useServiceLabels();
  const cat = useCatLabel();
  const { name, tagline, duration } = labels(service);
  const unitKey = (service.unit ?? "per task").replace(
    "per ",
    "",
  ) as keyof typeof s.services.units;
  const unitLabel = s.services.units[unitKey] ?? unitKey;
  const premiumRate = Number(service.premiumPrice) > 0 ? Number(service.premiumPrice) : 0;
  const isPremium = tier === "premium" && premiumRate > 0;
  const shownRate = isPremium ? premiumRate : service.price;

  return (
    <Link
      href={`/services/${service.id}${isPremium ? "?tier=premium" : ""}`}
      className="group card flex flex-col p-5 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg hover:shadow-blue-100/60"
    >
      <div className="flex items-start justify-between gap-3">
        {service.image ? (
          <Image
            src={service.image}
            alt={name}
            width={48}
            height={48}
            unoptimized
            className="h-12 w-12 rounded-2xl object-cover shadow-md shadow-black/10 transition duration-300 group-hover:-translate-y-0.5 group-hover:scale-105"
          />
        ) : (
          <span
            className={`grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br ${serviceTone(service.category)} text-white shadow-md shadow-black/10 transition duration-300 group-hover:-translate-y-0.5 group-hover:scale-105`}
          >
            <Icon className="h-6 w-6" strokeWidth={2} />
          </span>
        )}
        {isPremium ? (
          <span className="rounded-full bg-flame-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-flame-600">
            Premium
          </span>
        ) : service.popular && (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-amber-700">
            {s.services.popularBadge}
          </span>
        )}
      </div>

      <span className="mt-4 inline-flex w-fit rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
        {cat(service.category)}
      </span>

      <h3 className="mt-3 text-base font-bold text-slate-900 group-hover:text-blue-700">
        {name}
      </h3>
      <p className="mt-1 line-clamp-2 text-sm leading-5 text-slate-500">{tagline}</p>
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
        <span className="flex items-center gap-1 font-bold text-slate-900">
          <IndianRupee className="h-3.5 w-3.5" />
          {shownRate}
          <span className="font-normal text-slate-500">/{unitLabel}</span>
          {isPremium && <span className="text-[11px] font-bold text-flame-600">premium</span>}
        </span>
        <span className="flex items-center gap-1 text-slate-500">
          <Clock className="h-3.5 w-3.5" />
          {duration}
        </span>
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <Users className="h-3.5 w-3.5" />
        {availableCount} Kaamdaar available
        <span className="font-normal text-slate-400">in Jaipur</span>
      </div>
    </Link>
  );
}
