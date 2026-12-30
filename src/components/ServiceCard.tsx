import Image from "next/image";
import { useRouter } from "next/navigation";
import type { Service } from "../lib/types";
import { Clock, Crown, X, CalendarClock } from "lucide-react";
import { useApp } from "./AppProvider";
import { useEffect, useState } from "react";
import { fill, useCatLabel, useLang, useServiceLabels } from "../lib/i18n";
import { FALLBACK_ICON, ICONS, SERVICE_ICONS } from "../lib/service-icons";

const NO_PROVIDER_POPUP = "No providers are available for this service right now. Please try again after some time.";

const CATEGORY_TONES = [
  "bg-softorange text-flame-deep",
  "bg-primary-light text-primary",
  "bg-provider-card-alt text-provider-green-dark",
  "bg-sky text-navy",
  "bg-softorange text-flame-deep",
  "bg-primary-light text-primary",
];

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
  const tone = CATEGORY_TONES[Math.abs(service.category.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % CATEGORY_TONES.length];

  const openCard = () => {
    if (unavailable) {
      setShowUnavailable(true);
      return;
    }
    router.push(href);
  };

  return (
    <>
      <article
        role="link"
        tabIndex={0}
        onClick={openCard}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openCard();
          }
        }}
        className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-3xl border border-[#C9D9EC] bg-white shadow-[0_4px_16px_rgba(0,28,60,0.05)] transition-all duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-[0_12px_32px_rgba(0,28,60,0.10)]"
      >
        {/* Media header */}
        <div className="relative h-40 w-full overflow-hidden bg-sky">
          {service.image && !imgFailed ? (
            <Image
              src={service.image}
              alt={name}
              fill
              unoptimized
              onError={() => setImgFailed(true)}
              className="object-contain p-4 transition duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className={`flex h-full w-full items-center justify-center ${tone}`}>
              <Icon className="h-12 w-12 transition duration-300 group-hover:scale-105" strokeWidth={1.7} />
            </div>
          )}
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-navy shadow-sm backdrop-blur">
              {cat(service.category)}
            </span>
            {isPremium ? (
              <span className="rounded-full border border-amber-200 bg-amber-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-amber-800 shadow-sm">
                {s.services.premium}
              </span>
            ) : (
              <>
                {tier !== "regular" && premiumRate > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-flame-deep shadow-sm backdrop-blur">
                    <Crown className="h-3 w-3" /> {s.services.premium}
                  </span>
                )}
                {service.popular && (
                  <span className="rounded-full border border-amber-200 bg-amber-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-amber-800 shadow-sm">
                    {s.services.popularBadge}
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col justify-between gap-4 p-5">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-provider-green-deep">
                <span className={`h-2 w-2 rounded-full ${unavailable ? "bg-amber-hover" : "bg-[#028761]"}`} />
                {unavailable
                  ? (s.services.bookLater ?? "Book Later")
                  : fill(s.services.available, { count: availableCount || 5 })}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-navy">
                <span className="text-amber-hover">★</span> 4.8
              </span>
            </div>
            <h3 className="text-[17px] font-bold leading-6 text-navy transition group-hover:text-primary">
              {name}
            </h3>
            <p className="line-clamp-2 text-sm leading-5 text-[#334155]">{tagline}</p>
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-[#334155]">
              <Clock className="h-3.5 w-3.5" /> {duration}
              {isPremium && <span className="text-flame-deep">• {s.services.premiumRate}</span>}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[#C9D9EC] pt-3">
            <div className="min-w-0">
              <span className="block text-[11px] text-[#334155]">{langStartingAt(s)}</span>
              <p className="font-mono text-xl font-bold leading-7 text-navy">
                ₹{shownRate}
                <span className="font-sans text-xs font-medium text-[#334155]">/{unitLabel}</span>
              </p>
            </div>
            <span
              className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition ${
                unavailable
                  ? "border border-amber-200 bg-amber-100 text-amber-900 group-hover:bg-amber-200"
                  : "bg-flame text-white group-hover:bg-flame-deep"
              }`}
            >
              {unavailable ? (s.services.bookLater ?? "Book Later") : s.providers.bookNow}
            </span>
          </div>
        </div>
      </article>

      {showUnavailable && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#0F2244]/60 p-4 backdrop-blur-sm"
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
            className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white p-7 text-center shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowUnavailable(false)}
              className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-sky text-[#334155] transition hover:bg-lightblue hover:text-navy"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-softorange">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-flame text-white shadow-lg shadow-flame/25">
                <CalendarClock className="h-7 w-7" />
              </span>
            </div>
            <h3 id="no-provider-title" className="mt-5 text-xl font-bold text-navy">
              {s.services.bookLater ?? "Book Later"}
            </h3>
            <p className="mt-2 text-[15px] leading-6 text-[#334155]">{NO_PROVIDER_POPUP}</p>
            <button
              type="button"
              onClick={() => setShowUnavailable(false)}
              className="btn-primary mt-6 w-full"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function langStartingAt(s: ReturnType<typeof useLang>["s"]): string {
  const anyS = s as unknown as { services?: { startingAt?: string } };
  return anyS.services?.startingAt ?? "Starting at";
}
