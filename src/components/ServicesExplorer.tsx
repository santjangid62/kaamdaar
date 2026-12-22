"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search, X } from "lucide-react";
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
  const { location } = useApp();
  const { s, lang } = useLang();
  const [q, setQ] = useState(initialQuery);
  const [cat, setCat] = useState(initialCategory);
  const [tier, setTier] = useState<ServiceTier>(initialTier);
  // null follows the current tier's top price until the customer moves it.
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [minRating, setMinRating] = useState(0);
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

  const serviceCategoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    services.forEach((s) => counts.set(s.category, (counts.get(s.category) ?? 0) + 1));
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
    router.push(`/services${qs ? `?${qs}` : ""}`);
  }

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const words = term.split(/\s+/).filter(Boolean);
    const haystack = (s: Service & { nameHi?: string; descriptionHi?: string }) =>
      [
        s.name, s.nameHi, s.category, s.categoryHi, s.tagline,
        s.description, s.descriptionHi, s.id.replace(/[-_]/g, " "),
      ].filter(Boolean).join(" ").toLowerCase();
    const matchesText = (s: Service & { nameHi?: string; descriptionHi?: string }) => {
      const hay = haystack(s);
      return words.every((word) => hay.includes(word));
    };
    const list = services.filter((s) => {
      const children = subServices.filter(
        (child) => (child as Service & { parent?: string }).parent === s.id,
      );
      const matchTerm = !term || matchesText(s) || children.some((child) => matchesText(child));
      let matchCat = true;
      if (cat !== "All") {
        const sub = subcategories.find((x) => x.id === cat || x.name === cat);
        if (sub) {
          matchCat = s.subcategoryId === sub.id || s.category === sub.name || s.category === sub.categoryName;
        } else {
          matchCat = s.category === cat;
        }
      }
      const rating = s.rating ?? 0;
      const matchRating = minRating === 0 || (rating > 0 && rating >= minRating);
      return matchTerm && matchCat && rateOf(s) <= priceLimit && matchRating;
    });
    const sorted = [...list];
    if (sort === "price-asc") sorted.sort((a, b) => rateOf(a) - rateOf(b));
    if (sort === "price-desc") sorted.sort((a, b) => rateOf(b) - rateOf(a));
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, q, cat, priceLimit, sort, tier, minRating, counts]);

  const place = location?.label?.split(",")[0] ?? s.services.yourArea;
  const activeFilters = (cat !== "All" ? 1 : 0) + (maxPrice != null ? 1 : 0) + (tier !== "all" ? 1 : 0) + (minRating > 0 ? 1 : 0);

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-[264px_minmax(0,1fr)]">
      {/* ── filters sidebar ─────────────────────────────── */}
      <aside className="flex flex-col gap-4 self-stretch">
        <div className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-normal uppercase tracking-wide text-slate-700">
            {s.services.filters}
          </h2>
          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() => {
                setCat("All");
                setMaxPrice(null);
                setTier("all");
                setMinRating(0);
                router.push("/services");
              }}
              className="flex items-center gap-1 text-xs font-normal text-flame-600 hover:underline"
            >
              <X className="h-3.5 w-3.5" /> {s.services.clearAll}
            </button>
          )}
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-normal text-slate-900">{s.services.category}</legend>
          <ul className="mt-3 space-y-1.5">
            <li>
              <button
                type="button"
                onClick={() => go(q, "All")}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-normal transition ${cat === "All" ? "bg-primary-light text-primary" : "text-slate hover:bg-slate-50"}`}
              >
                <span className="flex-1 text-left">{lang === "hi" ? "सभी" : "All"}</span>
                <span className="text-xs text-slate-400">({services.length})</span>
              </button>
            </li>
            {categoryList.map((record) => {
              const Icon = (record.icon ? ICONS[record.icon] : undefined) ?? ICONS[categoryIconKey(record.name, record.name)] ?? FALLBACK_ICON;
              const count = serviceCategoryCounts.get(record.name) ?? services.filter((s) => s.category === record.name).length;
              const subs = subcategories.filter((sc) => sc.categoryId === record.id || sc.categoryName === record.name);
              const selected = cat === record.name;
              return (
                <li key={record.id} className="rounded-lg">
                  <button
                    type="button"
                    onClick={() => go(q, record.name)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-normal transition ${selected ? "bg-primary-light text-primary" : "text-slate-700 hover:bg-offwhite"}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 text-left">{lang === "hi" ? (record.nameHi || record.name) : record.name}</span>
                    <span className="text-xs text-slate-400">({count})</span>
                  </button>
                  {subs.length > 0 && (
                    <ul className="ml-6 mt-1 space-y-1 border-l border-slate-200 pl-2">
                      {subs.map((sc) => {
                        const SubIcon = (sc.icon ? ICONS[sc.icon] : undefined) ?? ICONS[categoryIconKey(sc.name, record.name)] ?? FALLBACK_ICON;
                        const subCount = services.filter((s) => s.subcategoryId === sc.id || s.category === sc.name).length;
                        const subSelected = cat === sc.id || cat === sc.name;
                        return (
                          <li key={sc.id}>
                            <button
                              type="button"
                              onClick={() => go(q, sc.id)}
                              className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-xs font-normal transition ${subSelected ? "bg-primary-light text-primary" : "text-slate-500 hover:bg-offwhite"}`}
                            >
                              <SubIcon className="h-3.5 w-3.5 shrink-0" />
                              <span className="flex-1 text-left">{lang === "hi" ? (sc.nameHi || sc.name) : sc.name}</span>
                              <span className="text-[10px] text-slate-400">({subCount})</span>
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

        <fieldset className="mt-6">
          <legend className="text-sm font-normal text-slate-900">{s.services.serviceType}</legend>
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
                  router.push(`/services${next.toString() ? `?${next}` : ""}`);
                }}
                className={`rounded-xl border px-2 py-2 text-sm font-normal transition ${
                  tier === option
                    ? "border-flame bg-flame text-navy"
                    : "border-slate-200 bg-white text-slate hover:border-flame-400"
                }`}
              >
                {option === "premium" ? s.services.premium : option === "regular" ? s.services.regular : s.services.all}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            {tier === "premium" ? s.services.premiumNote : tier === "regular" ? s.services.regularNote : s.services.allNote}
          </p>
        </fieldset>

        <fieldset className="mt-6">
          <legend className="text-sm font-normal text-slate-900">{lang === "hi" ? "रेटिंग" : "Rating"}</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4, 5].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setMinRating(r)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-normal transition ${
                  minRating === r
                    ? "border-flame bg-flame text-navy"
                    : "border-slate-200 bg-white text-slate-700 hover:border-flame-400"
                }`}
              >
                {r === 0 ? (lang === "hi" ? "सभी" : "All") : `${r}★+`}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mt-6">
          <div className="flex items-center justify-between text-sm">
            <span className="font-normal text-slate-900">{s.services.priceRange}</span>
            <span className="font-normal text-flame-600">₹{priceLimit}</span>
          </div>
          <input
            type="range"
            min={50}
            max={priceCeiling}
            step={10}
            value={priceLimit}
            onChange={(e) => setMaxPrice(Number(e.target.value))}
            className="mt-3 w-full accent-blue-600"
            aria-label="Maximum price"
          />
          <div className="mt-1 flex justify-between text-xs text-slate-400">
            <span>₹50</span>
            <span>₹{priceCeiling}</span>
          </div>
        </div>
      </div>

      <div className="card p-4">
        <p className="text-xs font-normal uppercase tracking-wide text-slate-500">
          {lang === "hi" ? "विज्ञापन" : "Sponsored"}
        </p>
        <div className="mt-3 flex flex-col gap-3">
          <div className="rounded-xl bg-gradient-to-br from-[#0B2240] via-[#155B55] to-[#FF7A00] p-4 text-white">
            <p className="text-[10px] uppercase tracking-widest text-white/70">Advertisement</p>
            <p className="mt-2 text-sm font-normal">Grow your business with Kaamdaar</p>
          </div>
          <div className="rounded-xl bg-gradient-to-br from-[#7C3AED] via-[#EC4899] to-[#F59E0B] p-4 text-white">
            <p className="text-[10px] uppercase tracking-widest text-white/70">Sponsored</p>
            <p className="mt-2 text-sm font-normal">Premium home care packages</p>
          </div>
          <div className="rounded-xl border border-[#DCE3ED] bg-white p-4 text-slate-700">
            <p className="text-[10px] uppercase tracking-widest text-slate-400">Partner offer</p>
            <p className="mt-2 text-sm font-normal">Save 20% on first booking</p>
          </div>
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
            Ad space
          </div>
        </div>
      </div>
    </aside>

      {/* ── results ─────────────────────────────────────── */}
      <div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(q, cat);
          }}
          className="relative mb-5 flex w-full max-w-none items-center gap-3"
        >
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={s.services.searchPlaceholder}
            className="field min-w-0 flex-1 pl-10"
          />
        </form>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">          <p className="text-sm text-slate">
            <span className="font-normal text-slate-900">
              {results.length}
            </span>{" "}
            {q ? `${s.services.resultsFor} “${q}”` : s.services.resultsWord}
            <span className="flex items-center gap-1 text-slate-400">
              {" "}
              {s.services.inLabel}{" "}
              <MapPin className="h-3.5 w-3.5 text-flame-600" /> {place}
            </span>
          </p>          <label className="flex items-center gap-2 text-sm text-slate-500">
            {s.services.sortBy}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-700 outline-none focus:border-blue-400"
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
          <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center">
            {tier !== "all" ? (
              <>
                <p className="font-normal text-slate-700">
                  No {tier === "premium" ? s.services.premium : s.services.regular} services with available providers right now.
                </p>
                <p className="mt-1 text-sm text-slate-500">{s.services.noServiceAvailableNote}</p>
                <button
                  type="button"
                  onClick={() => {
                    setTier("all");
                    router.push("/services");
                  }}
                  className="mt-4 inline-flex items-center justify-center rounded-full border border-flame-400 px-4 py-2 text-sm font-normal text-flame-600 transition hover:bg-flame-50"
                >
                  {s.services.all}
                </button>
              </>
            ) : (
              <>
                <p className="font-normal text-slate-700">
                  {fill(s.services.empty1, { q: q ? `“${q}”` : "" })}
                </p>
                <p className="mt-1 text-sm text-slate-500">{s.services.empty2}</p>
              </>
            )}
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((s) => (
              <ServiceCard key={s.id} service={s} tier={tier} availableCount={counts[s.id]} />
            ))}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}