import Image from "next/image";
import { useRouter } from "next/navigation";
import type { Service } from "../lib/types";
import { Clock, IndianRupee, Crown, Check, CalendarClock, X } from "lucide-react";
import { useApp } from "./AppProvider";
import { useEffect, useState } from "react";
import { fill, useCatLabel, useLang, useServiceLabels } from "../lib/i18n";
import { FALLBACK_ICON, ICONS, SERVICE_ICONS, serviceTone } from "../lib/service-icons";

const NO_PROVIDER_POPUP = "No providers are available for this service right now. Please try again after some time.";

export default function ServiceCard({
  service,
  tier = "all",
  availableCount: countProp,
}: {
  service: Service;
  /** Which rate the customer is browsing: base rate, Premium rate, or both. */
  tier?: "all" | "regular" | "premium";
  /** Live count from the parent list; one batched call instead of one per card. */
  availableCount?: number;
}) {
  const router = useRouter();
  // static object lookup — admin icon, then id default, then generic tile
  const Icon =
    (service.icon ? ICONS[service.icon] : undefined) ??
    SERVICE_ICONS[service.id] ??
    FALLBACK_ICON;
  const { s } = useLang();
  const { providers } = useApp();
  const [imgFailed, setImgFailed] = useState(false);
  const [showUnavailable, setShowUnavailable] = useState(false);
  useEffect(() => { setImgFailed(false); setShowUnavailable(false); }, [service.id]);
  // Prefer the parent's batched count, else derive from the app-shell roster.
  // The roster fallback also respects the selected tier.
  const rosterCount = providers.filter((provider) => {
    if (!(provider.verified === true && provider.availabilityStatus === "available" && !provider.activeBookingId)) return false;
    if (!(provider.services ?? []).includes(service.id)) return false;
    if (tier === "premium") return provider.tier === "premium";
    if (tier === "regular") return provider.tier !== "premium";
    return true;
  }).length;
  const availableCount = countProp ?? rosterCount;
  // Do not show "Book Later" before the live count or roster has loaded.
  const countKnown = countProp !== undefined || providers.length > 0;
  const unavailable = countKnown && availableCount <= 0;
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
  const href = `/services/${service.id}${isPremium ? "?tier=premium" : ""}`;

  const openCard = () => {
    if (unavailable) {
      setShowUnavailable(true);
      return;
    }
    router.push(href);
  };

  return (
    <>
      <div
        role="link"
        tabIndex={0}
        onClick={openCard}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openCard();
          }
        }}
        className="group relative flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[var(--shadow-card)] transition-all duration-300 hover:-translate-y-1.5 hover:border-primary/40 hover:shadow-[var(--shadow-card-hover)]"
      >
        <div className="flex items-start justify-between gap-3">
          {service.image && !imgFailed ? (
            <Image
              src={service.image}
              alt={name}
              width={56}
              height={56}
              unoptimized
              onError={() => setImgFailed(true)}
              className="h-16 w-16 rounded-2xl bg-slate-50 object-contain p-2 shadow-md shadow-black/10 transition duration-300 group-hover:scale-105"
            />
          ) : (
            <span
              className={`grid h-14 w-14 place-items-center rounded-2xl ${serviceTone(service.category)} text-white shadow-lg shadow-black/10 transition duration-300 group-hover:scale-105`}
            >
              <Icon className="h-8 w-8" strokeWidth={2} />
            </span>
          )}
          {isPremium ? (
            <span className="rounded-full bg-flame-50 px-3 py-1 text-[11px] font-normal uppercase tracking-wide text-navy shadow-sm">
              {s.services.premium}
            </span>
          ) : (
            <>
              {premiumRate > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-flame-50 px-3 py-1 text-[11px] font-normal uppercase tracking-wide text-navy shadow-sm">
                  <Crown className="h-3 w-3" /> {s.services.premium}
                </span>
              )}
              {service.popular && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-normal uppercase tracking-wide text-amber-700 shadow-sm">
                  {s.services.popularBadge}
                </span>
              )}
            </>
          )}
        </div>

        <span className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-normal uppercase tracking-wide text-blue-800">
          {cat(service.category)}
        </span>

        <h3 className="mt-3 text-lg font-normal leading-tight text-slate-900 transition group-hover:text-blue-800">
          {name}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-slate-600">{tagline}</p>

        {labels(service).includes.length > 0 && (
          <ul className="mt-3 space-y-1">
            {labels(service).includes.slice(0, 3).map((item, i) => (
              <li key={i} className="flex items-start gap-1.5 text-xs leading-5 text-slate-600">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span className="line-clamp-1">{item}</span>
              </li>
            ))}
            {labels(service).includes.length > 3 && (
              <li className="text-xs font-normal text-slate-600">{fill(s.services.more, { count: labels(service).includes.length - 3 })}</li>
            )}
          </ul>
        )}

        <div className="mt-5 flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
          <div>
            <div className="flex items-baseline gap-1">
              <IndianRupee className="h-4 w-4 text-slate-900" />
              <span className="text-2xl font-normal tracking-tight text-slate-900">{shownRate}</span>
              <span className="text-sm font-normal text-slate-500">/{unitLabel}</span>
            </div>
            {isPremium && (
              <span className="mt-1 inline-block text-[11px] font-normal text-navy">{s.services.premiumRate}</span>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-normal text-slate-600">
            <Clock className="h-3.5 w-3.5" />
            {duration}
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-normal ${unavailable ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>
            <span className={`h-2 w-2 rounded-full ${unavailable ? "bg-amber-500" : "bg-emerald-500"}`} />
            {unavailable ? (s.services.bookLater ?? "Book Later") : fill(s.services.available, { count: availableCount })}
          </span>
          <span className="text-xs font-normal text-slate-600">{s.services.inJaipur}</span>
        </div>

        <div className="mt-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <span
            className={`inline-flex w-full items-center justify-center rounded-full px-4 py-2 text-sm font-normal text-white shadow-md transition ${
              unavailable
                ? "bg-amber-500 shadow-amber-500/30 group-hover:bg-amber-600"
                : "bg-blue-600 shadow-blue-600/30 group-hover:bg-blue-700"
            }`}
          >
            {unavailable ? (s.services.bookLater ?? "Book Later") : s.providers.bookNow}
          </span>
        </div>
      </div>

      {showUnavailable && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="no-provider-title"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setShowUnavailable(false);
          }}
        >
          <div
            className="relative w-full max-w-md overflow-hidden rounded-[28px] bg-white p-7 text-center shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowUnavailable(false)}
              className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-slate-700"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-amber-100 via-orange-100 to-flame-100 shadow-inner">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/30">
                <CalendarClock className="h-7 w-7" />
              </span>
            </div>
            <h3 id="no-provider-title" className="mt-5 text-xl font-normal text-slate-900">
              {s.services.bookLater ?? "Book Later"}
            </h3>
            <p className="mt-2 text-[15px] leading-6 text-slate-600">
              {NO_PROVIDER_POPUP}
            </p>
            <button
              type="button"
              onClick={() => setShowUnavailable(false)}
              className="mt-6 inline-flex w-full items-center justify-center rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-3 text-sm font-normal text-white shadow-lg shadow-amber-500/30 transition hover:brightness-105"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </>
  );
}
