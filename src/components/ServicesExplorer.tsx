"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search, Star, X } from "lucide-react";
import ServiceCard from "./ServiceCard";
import { FALLBACK_ICON, ICONS, categoryIconKey } from "../lib/service-icons";
import { useApp } from "./AppProvider";
import { fill, useLang } from "../lib/i18n";
import type { Service } from "../lib/types";

type ServiceTier = "all" | "regular" | "premium";

interface Props {
  initialQuery: string;
  initialCategory: string;
  initialTier: ServiceTier;
  services: Service[];
  /** Child services matched alongside their parent card when searching. */
  subServices?: Service[];
  categories?: Array<{ id: string; name: string; nameHi?: string; icon?: string; active?: boolean; order?: number }>;
  subcategories?: Array<{ id: string; name: string; nameHi?: string; categoryId?: string; categoryName?: string; icon?: string; active?: boolean; order?: number }>;
}

type Sort = "relevance" | "price-asc" | "price-desc" | "name";

const SORT_IDS: Sort[] = ["relevance", "price-asc", "price-desc", "name"];

/** Remounts whenever the URL query changes. */
export default function ServicesExplorer(props: Props) {
  const key = `${props.initialQuery}|${props.initialCategory}|${props.initialTier}`;
  return <Explorer key={key} {...props} />;
}

function Explorer({ initialQuery, initialCategory, initialTier, services, subServices = [], categories = [], subcategories = [] }: Props) {
  const router = useRouter();
  const { location, providers } = useApp();
  const { s, lang } = useLang();
  const [q, setQ] = useState(initialQuery);
  const [cat, setCat] = useState(initialCategory);
  const [tier, setTier] = useState<ServiceTier>(initialTier);
  // null follows the current tier's top price until the customer moves it.
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [minRating, setMinRating] = useState(0);
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("relevance");
  // One batched request for every card's live Pro count, refreshed in place.
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const ids = services.map((service) => service.id).join(",");
        if (!ids) return;
        // The counter must use the selected tier, or the Premium list keeps the
        // Regular Pros' numbers (and vice versa).
        const tierQuery = tier === "all" ? "" : `&tier=${tier}`;
        const response = await fetch(`/api/providers?serviceIds=${encodeURIComponent(ids)}${tierQuery}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { serviceCounts?: Record<string, number> };
        if (alive && data.serviceCounts) setCounts(data.serviceCounts);
      } catch {
        // Keep the last known counts when the network is unavailable.
      }
    };
    setCounts({});
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [services, tier]);

  /** Rate the customer pays at the selected tier. */
  const rateOf = (service: Service) =>
    tier === "premium" && Number(service.premiumPrice) > 0
      ? Number(service.premiumPrice)
      : service.price;

  const priceCeiling = useMemo(
    () => Math.max(...services.map((service) => (tier === "premium" && Number(service.premiumPrice) > 0 ? Number(service.premiumPrice) : service.price)), 100),
    [services, tier],
  );
  const priceLimit = maxPrice ?? priceCeiling;

  const onlineCountFor = (svc: Service) => {
    const roster = providers.filter((provider) => {
      if (!(provider.verified === true && provider.availabilityStatus === "available" && !provider.activeBookingId)) return false;
      if (!(provider.services ?? []).includes(svc.id)) return false;
      if (tier === "premium") return provider.tier === "premium";
      if (tier === "regular") return provider.tier !== "premium";
      return true;
    }).length;
    return counts[svc.id] ?? roster;
  };

  const serviceCategoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    services.forEach((svc) => counts.set(svc.category, (counts.get(svc.category) ?? 0) + 1));
    return counts;
  }, [services]);

  const categoryList = (categories && categories.length)
    ? categories
    : Array.from(serviceCategoryCounts.keys()).map((name) => ({ id: name, name, nameHi: undefined, icon: undefined, active: true, order: 0 }));

  function go(nextQ: string, nextCat: string) {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextCat !== "All") params.set("cat", nextCat);
    if (tier !== "all") params.set("tier", tier);
    const qs = params.toString();
    router.push(`/services${qs ? `?${qs}` : ""}`, { scroll: false });
  }

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const words = term.split(/\s+/).filter(Boolean);
    const haystack = (svc: Service & { nameHi?: string; descriptionHi?: string }) =>
      [
        svc.name, svc.nameHi, svc.category, svc.categoryHi, svc.tagline,
        svc.description, svc.descriptionHi, svc.id.replace(/[-_]/g, " "),
      ].filter(Boolean).join(" ").toLowerCase();
    const matchesText = (svc: Service & { nameHi?: string; descriptionHi?: string }) => {
      const hay = haystack(svc);
      return words.every((word) => hay.includes(word));
    };
    const list = services.filter((svc) => {
      const children = subServices.filter(
        (child) => (child as Service & { parent?: string }).parent === svc.id,
      );
      const matchTerm = !term || matchesText(svc) || children.some((child) => matchesText(child));
      let matchCat = true;
      if (cat !== "All") {
        const sub = subcategories.find((x) => x.id === cat || x.name === cat);
        if (sub) {
          matchCat = svc.subcategoryId === sub.id || svc.category === sub.name || svc.category === sub.categoryName;
        } else {
          matchCat = svc.category === cat;
        }
      }
      const rating = svc.rating ?? 0;
      const matchRating = minRating === 0 || (rating > 0 && rating >= minRating);
      const matchOnline = !onlineOnly || onlineCountFor(svc) > 0;
      return matchTerm && matchCat && rateOf(svc) <= priceLimit && matchRating && matchOnline;
    });
    const sorted = [...list];
    if (sort === "price-asc") sorted.sort((a, b) => rateOf(a) - rateOf(b));
    if (sort === "price-desc") sorted.sort((a, b) => rateOf(b) - rateOf(a));
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, q, cat, priceLimit, sort, tier, minRating, counts, onlineOnly, providers]);

  const place = location?.label?.split(",")[0] ?? s.services.yourArea;
  const activeFilters = (cat !== "All" ? 1 : 0) + (maxPrice != null ? 1 : 0) + (tier !== "all" ? 1 : 0) + (minRating > 0 ? 1 : 0) + (onlineOnly ? 1 : 0);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-12">
      {/* ── filters sidebar ─────────────────────────────── */}
      <aside className="flex flex-col gap-4 lg:col-span-3">
        <div className="rounded-2xl border border-[#C9D9EC] bg-white p-5 shadow-[0_4px_16px_rgba(0,28,60,0.05)]">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-navy">
              {lang === "hi" ? "कैटेगरी" : "Categories"}
            </h2>
            {activeFilters > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCat("All");
                  setMaxPrice(null);
                  setTier("all");
                  setMinRating(0);
                  setOnlineOnly(false);
                  router.push("/services", { scroll: false });
                }}
                className="flex items-center gap-1 text-xs font-semibold text-flame-deep hover:underline"
              >
                <X className="h-3.5 w-3.5" /> {s.services.clearAll}
              </button>
            )}
          </div>

          <fieldset className="mt-4">
            <legend className="sr-only">{s.services.category}</legend>
            <ul className="space-y-1">
              <li>
                <button
                  type="button"
                  onClick={() => go(q, "All")}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                    cat === "All" ? "bg-navy text-white" : "bg-sky/60 text-navy hover:bg-sky"
                  }`}
                >
                  <span className="flex-1 text-left">{lang === "hi" ? "सभी सेवाएं" : "All Services"}</span>
                  <span className={`font-mono text-xs tabular-nums ${cat === "All" ? "text-amber" : "text-[#5A687B]"}`}>{services.length}</span>
                </button>
              </li>
              {categoryList.map((record) => {
                const Icon = (record.icon ? ICONS[record.icon] : undefined) ?? ICONS[categoryIconKey(record.name, record.name)] ?? FALLBACK_ICON;
                const count = serviceCategoryCounts.get(record.name) ?? services.filter((svc) => svc.category === record.name).length;
                const subs = subcategories.filter((sc) => sc.categoryId === record.id || sc.categoryName === record.name);
                const selected = cat === record.name;
                return (
                  <li key={record.id} className="rounded-xl">
                    <button
                      type="button"
                      onClick={() => go(q, record.name)}
                      className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                        selected ? "bg-sky text-primary" : "text-navy hover:bg-sky/60"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 text-left">{lang === "hi" ? (record.nameHi || record.name) : record.name}</span>
                      <span className="font-mono text-xs tabular-nums text-[#5A687B]">{count}</span>
                    </button>
                    {subs.length > 0 && (
                      <ul className="ml-5 mt-1 space-y-1 border-l border-[#C9D9EC] pl-2.5">
                        {subs.map((sc) => {
                          const subCount = services.filter((svc) => svc.subcategoryId === sc.id || svc.category === sc.name).length;
                          const subSelected = cat === sc.id || cat === sc.name;
                          return (
                            <li key={sc.id}>
                              <button
                                type="button"
                                onClick={() => go(q, sc.id)}
                                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                                  subSelected ? "bg-primary-light text-primary" : "text-[#5A687B] hover:bg-sky/60"
                                }`}
                              >
                                <span className="flex-1 text-left">{lang === "hi" ? (sc.nameHi || sc.name) : sc.name}</span>
                                <span className="text-[10px] tabular-nums text-[#94A3B8]">{subCount}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>

          <div className="mt-5 border-t border-[#C9D9EC] pt-5">
            <fieldset>
              <legend className="text-sm font-semibold text-navy">{s.services.serviceType}</legend>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {((["all", "regular", "premium"] as const)).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={tier === option}
                    onClick={() => {
                      setTier(option);
                      setMaxPrice(null);
                      const next = new URLSearchParams();
                      if (q.trim()) next.set("q", q.trim());
                      if (cat !== "All") next.set("cat", cat);
                      if (option !== "all") next.set("tier", option);
                      router.push(`/services${next.toString() ? `?${next}` : ""}`, { scroll: false });
                    }}
                    className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                      tier === option
                        ? "border-flame bg-flame text-[#071B30]"
                        : "border-[#C9D9EC] bg-white text-navy hover:border-primary"
                    }`}
                  >
                    {option === "premium" ? s.services.premium : option === "regular" ? s.services.regular : s.services.all}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs leading-5 text-[#5A687B]">
                {tier === "premium" ? s.services.premiumNote : tier === "regular" ? s.services.regularNote : s.services.allNote}
              </p>
            </fieldset>

            <fieldset className="mt-5">
              <legend className="text-sm font-semibold text-navy">{lang === "hi" ? "रेटिंग" : "Rating"}</legend>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMinRating(0)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    minRating === 0
                      ? "border-flame bg-flame text-[#071B30]"
                      : "border-[#C9D9EC] bg-white text-navy hover:border-primary"
                  }`}
                >
                  {lang === "hi" ? "सभी" : "All"}
                </button>
                <div className="flex items-center gap-0.5 rounded-full border border-[#C9D9EC] bg-white px-2 py-1.5 shadow-[0_2px_6px_rgba(0,28,60,0.04)]">
                  {[1, 2, 3, 4, 5].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setMinRating(r)}
                      aria-label={`${r} stars and up`}
                      className="p-0.5 transition hover:scale-110"
                    >
                      <Star
                        className={`h-5 w-5 transition ${
                          r <= minRating
                            ? "fill-amber-hover text-amber-hover"
                            : "text-[#C9D9EC] hover:text-amber-hover/60"
                        }`}
                      />
                    </button>
                  ))}
                </div>
                {minRating > 0 && (
                  <span className="text-xs font-semibold tabular-nums text-navy">{minRating}★+</span>
                )}
              </div>
            </fieldset>

            <fieldset className="mt-5">
              <legend className="text-sm font-semibold text-navy">{lang === "hi" ? "उपलब्धता" : "Availability"}</legend>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {((["all", "online"] as const)).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={option === "online" ? onlineOnly : !onlineOnly}
                    onClick={() => setOnlineOnly(option === "online")}
                    className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                      (option === "online") === onlineOnly
                        ? "border-flame bg-flame text-[#071B30]"
                        : "border-[#C9D9EC] bg-white text-navy hover:border-primary"
                    }`}
                  >
                    {option === "online"
                      ? (lang === "hi" ? "अभी ऑनलाइन" : "Online now")
                      : (lang === "hi" ? "सभी" : "All")}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs leading-5 text-[#5A687B]">
                {onlineOnly
                  ? (lang === "hi" ? "सिर्फ वे सेवाएं जिनके प्रो अभी ऑनलाइन हैं।" : "Only services with providers online right now.")
                  : (lang === "hi" ? "सभी सेवाएं दिखाएं।" : "Show all services.")}
              </p>
            </fieldset>

            <div className="mt-5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-navy">{s.services.priceRange}</span>
                <span className="font-mono text-sm font-bold tabular-nums text-flame-deep">₹{priceLimit}</span>
              </div>
              <input
                type="range"
                min={50}
                max={priceCeiling}
                step={10}
                value={priceLimit}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                className="mt-3 w-full accent-primary"
                aria-label="Maximum price"
              />
              <div className="mt-1 flex justify-between text-xs text-[#94A3B8]">
                <span>₹50</span>
                <span>₹{priceCeiling}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-provider-border bg-provider-card-alt p-4">
          <span className="flex items-center gap-2 text-xs font-semibold text-provider-text">
            <span className="h-2 w-2 rounded-full bg-[#028761]" />
            {lang === "hi" ? "ऑनलाइन प्रो उपलब्ध" : "Instant Pros Online"}
          </span>
          <p className="mt-1 text-xs leading-5 text-provider-muted">
            {lang === "hi" ? "आस-पास के वेरिफाइड प्रो से जल्दी डिस्पैच।" : "Fast dispatch from verified pros near you."}
          </p>
        </div>

        <div className="rounded-2xl border border-[#C9D9EC] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5A687B]">
            {lang === "hi" ? "स्पॉन्सर्ड" : "Sponsored"}
          </p>
          <div className="mt-3 flex flex-col gap-3">
            <div className="rounded-xl bg-navy p-4 text-white">
              <p className="text-[10px] uppercase tracking-widest text-amber">Advertisement</p>
              <p className="mt-1.5 text-sm font-semibold">Grow your business with Kaamdaar</p>
            </div>
            <div className="rounded-xl bg-softorange p-4 text-navy">
              <p className="text-[10px] uppercase tracking-widest text-flame-deep">Partner offer</p>
              <p className="mt-1.5 text-sm font-semibold">Save 20% on first booking</p>
            </div>
          </div>
        </div>
      </aside>

      {/* ── results ─────────────────────────────────────── */}
      <div className="min-w-0 lg:col-span-9">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(q, cat);
          }}
          className="mb-5 flex flex-col gap-2.5 rounded-2xl border border-[#C9D9EC] bg-white p-2.5 shadow-[0_4px_16px_rgba(0,28,60,0.05)] sm:flex-row sm:items-center"
        >
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-3 h-5 w-5 text-[#5A687B]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={s.services.searchPlaceholder}
              className="w-full border-0 bg-transparent py-2.5 pl-10 pr-3 text-sm text-[#071B30] outline-none placeholder:text-[#94A3B8]"
            />
          </div>
          <button type="submit" className="btn-primary shrink-0 px-6 py-2.5">
            {lang === "hi" ? "खोजें" : "Search"}
          </button>
        </form>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#5A687B]">
            <span className="font-semibold text-navy">{results.length}</span>{" "}
            {q ? `${s.services.resultsFor} “${q}”` : s.services.resultsWord}
            <span className="mt-1 flex items-center gap-1 text-xs text-[#94A3B8] sm:mt-0 sm:inline-flex">
              {s.services.inLabel} <MapPin className="h-3.5 w-3.5 text-flame" /> {place}
            </span>
          </p>
          <label className="flex items-center gap-2 text-xs text-[#5A687B]">
            {s.services.sortBy}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="rounded-xl border border-[#C9D9EC] bg-white px-3 py-2 text-sm font-medium text-navy outline-none focus:border-primary"
            >
              {SORT_IDS.map((id, i) => (
                <option key={id} value={id}>
                  {s.services.sorts[i]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#C9D9EC] bg-white p-10 text-center">
            {tier !== "all" ? (
              <>
                <p className="font-semibold text-navy">
                  No {tier === "premium" ? s.services.premium : s.services.regular} services with available providers right now.
                </p>
                <p className="mt-1 text-sm text-[#5A687B]">{s.services.noServiceAvailableNote}</p>
                <button
                  type="button"
                  onClick={() => {
                    setTier("all");
                    router.push("/services", { scroll: false });
                  }}
                  className="btn-primary mt-4"
                >
                  {s.services.all}
                </button>
              </>
            ) : (
              <>
                <p className="font-semibold text-navy">
                  {fill(s.services.empty1, { q: q ? `“${q}”` : "" })}
                </p>
                <p className="mt-1 text-sm text-[#5A687B]">{s.services.empty2}</p>
              </>
            )}
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((svc) => (
              <ServiceCard key={svc.id} service={svc} tier={tier} availableCount={counts[svc.id]} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
