import Link from "next/link";
import Image from "next/image";
import type { Service } from "../lib/types";
import { Clock, IndianRupee, Crown, Check } from "lucide-react";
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
      className="group relative flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_18px_40px_-28px_rgba(15,23,42,0.35)] transition-all duration-300 hover:-translate-y-1.5 hover:border-blue-300 hover:shadow-[0_24px_50px_-24px_rgba(37,99,235,0.35)]"
    >
      <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${serviceTone(service.category)}`} />

      <div className="flex items-start justify-between gap-3">
        {service.image ? (
          <Image
            src={service.image}
            alt={name}
            width={56}
            height={56}
            unoptimized
            className="h-14 w-14 rounded-2xl object-cover shadow-md shadow-black/10 transition duration-300 group-hover:scale-105"
          />
        ) : (
          <span
            className={`grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br ${serviceTone(service.category)} text-white shadow-lg shadow-black/10 transition duration-300 group-hover:scale-105`}
          >
            <Icon className="h-7 w-7" strokeWidth={2} />
          </span>
        )}
        {isPremium ? (
          <span className="rounded-full bg-flame-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-flame-600 shadow-sm">
            Premium
          </span>
        ) : (
          <>
            {premiumRate > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-flame-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-flame-600 shadow-sm">
                <Crown className="h-3 w-3" /> Premium
              </span>
            )}
            {service.popular && (
              <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-700 shadow-sm">
                {s.services.popularBadge}
              </span>
            )}
          </>
        )}
      </div>

      <span className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
        {cat(service.category)}
      </span>

      <h3 className="mt-3 text-lg font-extrabold leading-tight text-slate-900 transition group-hover:text-blue-700">
        {name}
      </h3>
      <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-slate-500">{tagline}</p>

      {service.includes && service.includes.length > 0 && (
        <ul className="mt-3 space-y-1">
          {service.includes.slice(0, 3).map((item, i) => (
            <li key={i} className="flex items-start gap-1.5 text-xs leading-5 text-slate-600">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <span className="line-clamp-1">{item}</span>
            </li>
          ))}
          {service.includes.length > 3 && (
            <li className="text-xs font-semibold text-slate-400">+{service.includes.length - 3} more</li>
          )}
        </ul>
      )}

      <div className="mt-5 flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
        <div>
          <div className="flex items-baseline gap-1">
            <IndianRupee className="h-4 w-4 text-slate-900" />
            <span className="text-2xl font-black tracking-tight text-slate-900">{shownRate}</span>
            <span className="text-sm font-medium text-slate-500">/{unitLabel}</span>
          </div>
          {isPremium && (
            <span className="mt-1 inline-block text-[11px] font-bold text-flame-600">premium rate</span>
          )}
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
          <Clock className="h-3.5 w-3.5" />
          {duration}
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          {availableCount} available
        </span>
        <span className="text-xs font-semibold text-slate-400">in Jaipur</span>
      </div>

      <div className="mt-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
        <span className="inline-flex w-full items-center justify-center rounded-full bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-md shadow-blue-600/30">
          Book Now
        </span>
      </div>
    </Link>
  );
}
