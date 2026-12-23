"use client";

/**
 * Live numbers strip under the hero. Replaces the old hardcoded marketing
 * figures with real counts from /api/stats, refreshed every 20 seconds, so the
 * page keeps updating while it is open (Pros going on duty, jobs finishing).
 */
import { useEffect, useState } from "react";
import { BadgeCheck, LayoutGrid, Star, Users } from "lucide-react";
import { useLang } from "../lib/i18n";

type Stats = {
  customers: number;
  providers: number;
  onlinePros: number;
  services: number;
  completedBookings: number;
  liveBookings: number;
  avgRating: number;
  areas: number;
  updatedAt: string;
};

export default function LiveStats() {
  const { s, lang } = useLang();
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch("/api/stats", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as Stats;
        if (alive) setStats(data);
      } catch {
        /* keep the last numbers when the network blips */
      }
    }
    void load();
    const id = setInterval(load, 20_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  // A brand-new deployment has no rows yet (production without a database) —
  // showing a row of zeros would look broken, so the strip simply stays away
  // until there is something real to show.
  if (stats && stats.providers === 0 && stats.customers === 0) return null;

  const t = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const labels = s.stats;
  const value = (n: number | undefined, suffix = "") =>
    typeof n === "number" ? `${n.toLocaleString("en-IN")}${suffix}` : "—";

  const cards = [
    {
      icon: BadgeCheck,
      value: value(stats?.providers),
      label: labels[3].label,
      badge: stats ? `${stats.onlinePros} ${t("online", "ऑनलाइन")}` : "",
      tone: "bg-primary-light text-primary",
    },
    {
      icon: LayoutGrid,
      value: value(stats?.services),
      label: labels[2].label,
      badge: stats?.areas ? `${stats.areas} ${t("areas", "क्षेत्र")}` : "",
      tone: "bg-softorange text-flame-deep",
    },
    {
      icon: Users,
      value: value(stats?.customers),
      label: labels[0].label,
      badge: stats?.completedBookings
        ? `${stats.completedBookings.toLocaleString("en-IN")} ${t("bookings done", "बुकिंग पूरी")}`
        : "",
      tone: "bg-provider-card-alt text-provider-green-dark",
    },
    {
      icon: Star,
      value: stats ? (stats.avgRating ? `${stats.avgRating} ★` : "New") : "—",
      label: labels[1].label,
      badge: stats?.liveBookings
        ? `${stats.liveBookings} ${t("live now", "अभी लाइव")}`
        : "",
      tone: "bg-sky text-navy",
    },
  ];

  return (
    <section className="border-b border-[#C9D9EC] bg-white">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#028761]" />
            </span>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              {t("Kaamdaar right now — live", "कामदार अभी — लाइव")}
            </p>
          </div>
          <p className="text-[11px] text-[#5A687B]">
            {t("Live counts from our database — refreshed every 20 seconds", "डेटाबेस से लाइव आंकड़े — हर 20 सेकंड में अपडेट")}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4">
          {cards.map((card) => (
            <div key={card.label} className="flex items-center gap-3.5">
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${card.tone}`}>
                <card.icon className="h-[22px] w-[22px]" />
              </span>
              <div className="min-w-0">
                <dd className="font-mono text-xl font-bold tabular-nums leading-7 text-navy">
                  {card.value}
                </dd>
                <dt className="truncate text-xs text-[#5A687B]">
                  {card.label}
                  {card.badge ? <span className="text-[#028761]"> · {card.badge}</span> : null}
                </dt>
              </div>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
