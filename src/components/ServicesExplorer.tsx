"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search, X } from "lucide-react";
import ServiceCard from "./ServiceCard";
import { useApp } from "./AppProvider";
import { fill, useCatLabel, useLang } from "../lib/i18n";
import type { Service } from "../lib/types";

type ServiceTier = "regular" | "premium";

interface Props {
  initialQuery: string;
  initialCategory: string;
  initialTier: ServiceTier;
  services: Service[];
}

type Sort = "relevance" | "price-asc" | "price-desc" | "name";

const SORT_IDS: Sort[] = ["relevance", "price-asc", "price-desc", "name"];

/** Remounts whenever the URL query changes. */
export default function ServicesExplorer(props: Props) {
  const key = `${props.initialQuery}|${props.initialCategory}|${props.initialTier}`;
  return <Explorer key={key} {...props} />;
}

function Explorer({ initialQuery, initialCategory, initialTier, services }: Props) {
  const router = useRouter();
  const { location } = useApp();
  const { s, lang } = useLang();
  const catLabel = useCatLabel();
  const [q, setQ] = useState(initialQuery);
  const [cat, setCat] = useState(initialCategory);
  const [tier, setTier] = useState<ServiceTier>(initialTier);
  // null follows the current tier's top price until the customer moves it.
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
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
        // Regular Pros' numbers.
        const tierQuery = tier === "premium" ? "&tier=premium" : "";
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

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    services.forEach((s) => counts.set(s.category, (counts.get(s.category) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [services]);

  function go(nextQ: string, nextCat: string) {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextCat !== "All") params.set("cat", nextCat);
    if (tier === "premium") params.set("tier", "premium");
    const qs = params.toString();
    router.push(`/services${qs ? `?${qs}` : ""}`);
  }

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = services.filter((s) => {
      const matchTerm =
        !term ||
        s.name.toLowerCase().includes(term) ||
        (s.nameHi ?? "").toLowerCase().includes(term) ||
        s.category.toLowerCase().includes(term) ||
        s.tagline.toLowerCase().includes(term) ||
        s.description.toLowerCase().includes(term);
      const matchCat = cat === "All" || s.category === cat;
      return matchTerm && matchCat && rateOf(s) <= priceLimit;
    });
    const sorted = [...list];
    if (sort === "price-asc") sorted.sort((a, b) => rateOf(a) - rateOf(b));
    if (sort === "price-desc") sorted.sort((a, b) => rateOf(b) - rateOf(a));
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [services, q, cat, priceLimit, sort, tier]);

  const place = location?.label?.split(",")[0] ?? s.services.yourArea;
  const activeFilters = (cat !== "All" ? 1 : 0) + (maxPrice != null ? 1 : 0) + (tier === "premium" ? 1 : 0);

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-[264px_minmax(0,1fr)]">
      {/* ── filters sidebar ─────────────────────────────── */}
      <aside className="card sticky top-20 h-[calc(100vh-5rem)] max-h-[calc(100vh-5rem)] overflow-y-auto self-start p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-extrabold uppercase tracking-wide text-slate-700">
            {s.services.filters}
          </h2>
          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() => {
                setCat("All");
                setMaxPrice(null);
                setTier("regular");
              }}
              className="flex items-center gap-1 text-xs font-semibold text-flame-600 hover:underline"
            >
              <X className="h-3.5 w-3.5" /> {s.services.clearAll}
            </button>
          )}
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-bold text-slate-900">{s.services.category}</legend>
          <ul className="mt-3 space-y-2">
            {categories.map(([c, count]) => (
              <li key={c}>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={cat === c}
                    onChange={() => go(q, cat === c ? "All" : c)}
                    className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                  />
                  <span className="flex-1">{lang === "hi" ? (services.find((service) => service.category === c)?.categoryHi || catLabel(c)) : c}</span>
                  <span className="text-xs text-slate-400">({count})</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>

        <fieldset className="mt-6">
          <legend className="text-sm font-bold text-slate-900">Service type</legend>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {((["regular", "premium"] as const)).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={tier === option}
                onClick={() => {
                  setTier(option);
                  setMaxPrice(null);
                }}
                className={`rounded-xl border px-3 py-2 text-sm font-bold transition ${
                  tier === option
                    ? "border-flame bg-flame text-navy"
                    : "border-slate-200 bg-white text-slate-600 hover:border-flame-400"
                }`}
              >
                {option === "premium" ? "Premium" : "Regular"}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            {tier === "premium"
              ? "Premium Pros charge the branded rate shown on each service."
              : "Regular Pros charge the base rate shown on each service."}
          </p>
        </fieldset>

        <div className="mt-6">
          <div className="flex items-center justify-between text-sm">
            <span className="font-bold text-slate-900">{s.services.priceRange}</span>
            <span className="font-semibold text-flame-600">₹{priceLimit}</span>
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

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">          <p className="text-sm text-slate-600">
            <span className="font-extrabold text-slate-900">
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
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-700 outline-none focus:border-blue-400"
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
            <p className="font-semibold text-slate-700">
              {fill(s.services.empty1, { q: q ? `“${q}”` : "" })}
            </p>
            <p className="mt-1 text-sm text-slate-500">{s.services.empty2}</p>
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