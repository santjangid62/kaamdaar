"use client";

/**
 * Home page body (client so it can read the language switcher).
 * The route file (src/app/page.tsx) keeps exporting `metadata`.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  AirVent,
  ArrowRight,
  BadgeCheck,
  Check,
  Crown,
  IndianRupee,
  CalendarCheck,
  Car,
  ChefHat,
  Clock,
  Droplets,
  Fan,
  Hammer,
  LayoutGrid,
  MapPin,
  Mic,
  MessageCircleQuestion,
  PaintRoller,
  Plug,
  Refrigerator,
  Search,
  ShieldCheck,
  Shirt,
  Sparkles,
  SprayCan,
  Star,
  Utensils,
  Wind,
  Wrench,
} from "lucide-react";
import HeroSearch from "./HeroSearch";
import AreasWeServe from "./AreasWeServe";
import LiveStats from "./LiveStats";
import { fill, useCatLabel, useLang } from "../lib/i18n";
import { INCLUDE_HI, SERVICE_DETAIL_HI, SERVICE_HI } from "../lib/strings";
import { openVoiceAssistant } from "../lib/assistant";
import { FALLBACK_ICON, ICONS, SERVICE_ICONS, categoryIconKey, serviceTone } from "../lib/service-icons";
import { useApp } from "./AppProvider";
import { haversineKm } from "../lib/geo";
import type { Provider, Service } from "../lib/types";

/** Icons for the popular-services grid, keyed by service id (admin-managed). */
const TILE_ICONS: Record<string, typeof Clock> = {
  "hourly-bookings": Clock,
  "kitchen-cleaning": SprayCan,
  "kitchen-prep": ChefHat,
  utensils: Utensils,
  "bathroom-cleaning": Droplets,
  "sweeping-mopping": Sparkles,
  laundry: Shirt,
  "ironing-folding": Wind,
  "fridge-cleaning": Refrigerator,
  "fan-cleaning": Fan,
  "car-surface-cleaning": Car,
  "ac-service": AirVent,
  plumbing: Wrench,
  electrical: Plug,
  painting: PaintRoller,
  carpentry: Hammer,
};

const STEPS_ICONS = [Search, CalendarCheck, MapPin, ShieldCheck];

const testimonials = [
  { name: "Priya Sharma", place: "Malviya Nagar, Jaipur" },
  { name: "Amit Verma", place: "Sector 56, Gurugram" },
  { name: "Neha Chawla", place: "Jagatpura, Jaipur" },
];

const VOICE_CARD_ICONS = [Mic, CalendarCheck, MapPin];

export default function HomeView({
  initialServices = [],
  initialProviders = [],
}: {
  /** Catalogue rendered by the server, so the first HTML never shows 0 services. */
  initialServices?: Service[];
  /** Provider roster rendered by the server, so the first HTML never shows 0 Pros. */
  initialProviders?: Provider[];
}) {
  const { lang, s } = useLang();
  const catLabel = useCatLabel();
  const { services, providers, settings, categoryRecords, location, catalogReady } = useApp();
  // Use the server data until the client catalogue fetch finishes.
  const liveServices = catalogReady ? services : initialServices;
  const liveProviders = providers.length > 0 ? providers : initialProviders;
  // Start with the server catalogue so the first HTML already shows tiles.
  const [tiles, setTiles] = useState<Service[]>(() => initialServices.slice(0, 10));
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  useEffect(() => {
    // Pick the tiles after mount; the update must not run inside the effect body.
    const timer = window.setTimeout(() => {
      // Weighted random sampling: admin-popular and most-booked services appear more often,
      // while the featured selection changes on each fresh page visit.
      const pool = [...liveServices];
      const selected: Service[] = [];
      const remaining = [...pool];
      while (remaining.length && selected.length < 10) {
        const weights = remaining.map((service) => 1 + (service.popular ? 4 : 0) + Math.min(8, Math.log2(1 + Number((service as typeof service & { bookingCount?: number }).bookingCount ?? 0))));
        const total = weights.reduce((sum, weight) => sum + weight, 0);
        let pick = Math.random() * total;
        let index = 0;
        for (; index < weights.length - 1 && pick >= weights[index]; index++) pick -= weights[index];
        selected.push(remaining.splice(index, 1)[0]);
      }
      setTiles(selected);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [liveServices]);
  const onlinePros = liveProviders.filter(
    (p) => (p as { status?: string }).status === "Online",
  ).length;
  const serviceAreas = new Set(liveProviders.map((p) => (p.city ?? "").trim()).filter(Boolean)).size;
  const heroTitle = settings[`home_hero_title_${lang}`]?.trim() ||
    [s.hero.title1, s.hero.title2, s.hero.title3].join(" ");
  const heroWords = heroTitle.split(/\s+/);
  const heroLead = heroWords.slice(0, -1).join(" ");
  const heroAccent = heroWords.at(-1) ?? "";
  const heroSubtitle = settings[`home_hero_subtitle_${lang}`]?.trim() || s.hero.sub;

  function itemLabel(serviceId: string, item: string, index: number): string {
    if (lang !== "hi") return item;
    return SERVICE_DETAIL_HI[serviceId]?.includes?.[index] ?? INCLUDE_HI[item] ?? item;
  }

  function tileLabel(id: string, fallback: string): string {
    const service = liveServices.find((item) => item.id === id);
    const parts = fallback.split(/\s+\/\s+/);
    if (lang !== "hi") return parts[0]?.trim() || fallback;
    return SERVICE_HI[id]?.name || service?.nameHi || (parts.length > 1 ? parts.slice(1).join(" / ").trim() : fallback);
  }

  return (
    <div>
      {/* ── hero ───────────────────────────────────────────── */}
      <section className="relative isolate overflow-hidden bg-[#EDF7FF]">
        <Image
          src="/hero-home.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-[72%_center]"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#F5FAFF_0%,#F5FAFF_34%,rgba(245,250,255,0.86)_52%,rgba(245,250,255,0.18)_78%,rgba(245,250,255,0.05)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#F5FAFF] to-transparent" />

        <div className="section-shell relative grid min-h-[620px] items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.02fr)_minmax(340px,0.78fr)] lg:py-20">
          <div className="w-full max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#FFCD38] bg-white/90 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-navy shadow-sm backdrop-blur sm:text-xs">
              <BadgeCheck className="h-3.5 w-3.5 text-[#B75000]" />
              {s.hero.badge}
            </span>

            <h1 className="mt-5 max-w-2xl text-[2.5rem] font-extrabold leading-[1.08] tracking-[-0.03em] text-navy sm:text-5xl lg:text-6xl">
              {heroLead}{" "}
              <span className="text-[#B75000]">
                {heroAccent}
              </span>
            </h1>

            <p className="mt-4 max-w-xl text-base leading-7 text-slate-700 sm:text-lg sm:leading-8">
              {heroSubtitle}
            </p>

            <div className="mt-6 max-w-xl">
              <HeroSearch />
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link href="/services" className="btn-primary px-6 py-3 text-sm">
                {lang === "hi" ? "सेवा बुक करें" : "Book a service"} <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/how-it-works" className="inline-flex items-center gap-2 border border-[#C9D9EC] bg-white px-6 py-3 text-sm font-bold text-navy transition hover:border-[#1749AA] hover:bg-[#EDF7FF]">
                {lang === "hi" ? "कैसे काम करता है" : "How it works"}
              </Link>
            </div>

            <ul className="mt-8 grid max-w-xl grid-cols-2 gap-2.5 sm:grid-cols-4">
              {s.hero.trust.map((label, i) => {
                const Icon = [BadgeCheck, LayoutGrid, MapPin, ShieldCheck][i];
                return (
                  <li
                    key={label}
                    className="flex items-center gap-2 border border-[#DCE3ED] bg-white/90 px-2.5 py-2 text-[11px] font-semibold leading-4 text-navy shadow-sm backdrop-blur sm:text-xs"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#B75000]" />
                    {label}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Real catalogue preview balances the hero and gives visitors a clear next step. */}
          <div className="relative mx-auto w-full max-w-xl lg:ml-auto">
            <div className="relative overflow-hidden rounded-2xl border border-[#DCE3ED] bg-white/95 p-5 shadow-[0_24px_60px_-30px_rgba(0,28,60,0.35)] backdrop-blur sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#B75000]">
                    {lang === "hi" ? "आपकी जरूरत के लिए" : "MADE FOR YOUR EVERYDAY"}
                  </span>
                  <h2 className="mt-2 text-xl font-extrabold text-navy sm:text-2xl">
                    {lang === "hi" ? "घर की हर सेवा, एक जगह" : "The right help, right at home"}
                  </h2>
                  <p className="mt-1.5 max-w-xs text-sm leading-6 text-slate-600">
                    {lang === "hi" ? "अपनी जरूरत की सेवा चुनें और बुकिंग शुरू करें।" : "Explore services and find the help you need."}
                  </p>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-[#FFCD38] bg-[#FFF6D9] text-[#B75000]">
                  <Sparkles className="h-5 w-5" />
                </span>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3">
                {tiles.slice(0, 4).map((service, index) => {
                  const ServiceIcon =
                    TILE_ICONS[service.id] ??
                    (service.icon ? ICONS[service.icon] : undefined) ??
                    SERVICE_ICONS[service.id] ??
                    FALLBACK_ICON;
                  return (
                    <Link
                      key={service.id}
                      href={`/services/${service.id}`}
                      className="group flex min-h-28 flex-col justify-between rounded-xl border border-[#DCE3ED] bg-[#F5FAFF] p-4 transition duration-200 hover:-translate-y-1 hover:border-[#FFCD38] hover:bg-white"
                    >
                      <span className="flex items-center justify-between">
                        <span className={`grid h-10 w-10 place-items-center rounded-xl ${index % 2 === 0 ? "bg-flame text-navy" : "bg-[#DCEAF7] text-[#1749AA]"}`}>
                          <ServiceIcon className="h-5 w-5" />
                        </span>
                        <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-1 group-hover:text-[#B75000]" />
                      </span>
                      <span className="mt-4 line-clamp-2 text-sm font-bold leading-5 text-navy">
                        {tileLabel(service.id, service.name)}
                      </span>
                      {service.includes && service.includes.length > 0 && (
                        <ul className="mt-2 space-y-0.5 text-left">
                          {service.includes.slice(0, 2).map((item, i) => (
                            <li key={i} className="flex items-start gap-1 text-xs leading-5 text-slate-600">
                              <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                              <span className="line-clamp-1">{itemLabel(service.id, item, i)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-navy">
                        <IndianRupee className="h-3 w-3" />{service.price}
                      </span>
                      <span className="mt-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                        <span className="inline-flex items-center justify-center rounded-full bg-flame px-3 py-1 text-[10px] font-bold text-navy shadow-md">
                          {s.providers.bookNow}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>

              <Link
                href="/services"
                className="mt-4 flex items-center justify-between rounded-xl bg-flame px-4 py-3.5 text-sm font-extrabold text-navy transition hover:bg-orange-300"
              >
                {lang === "hi" ? "सभी सेवाएं देखें" : "Explore all services"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="absolute -bottom-5 -left-4 hidden items-center gap-2 rounded-full border border-[#DCE3ED] bg-white/95 px-4 py-2.5 text-xs font-semibold text-navy shadow-xl backdrop-blur sm:flex">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              {lang === "hi" ? "आपकी सुविधा, आपकी पसंद" : "Convenience on your terms"}
            </div>
          </div>
        </div>
      </section>

      {/* ── all categories ─────────────────────────────────── */}
      <section className="section-shell bg-offwhite py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              {lang === "hi" ? "सभी कैटेगरी" : "All Categories"}
            </h2>
            <p className="mt-1.5 text-slate-600">
              {lang === "hi" ? "अपनी ज़रूरत के हिसाब से चुनें" : "Choose what your home needs today"}
            </p>
          </div>
          <Link href="/services" className="text-sm font-semibold text-blue-600 hover:underline">
            {lang === "hi" ? "सभी सेवाएं देखें" : "View all services"}
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {(categoryRecords.length ? categoryRecords : liveServices.reduce((acc, s) => {
            if (!acc.some((c) => c.name === s.category)) acc.push({ id: s.category, name: s.category, icon: undefined, active: true, order: acc.length });
            return acc;
          }, [] as Array<{ id: string; name: string; icon?: string; active?: boolean; order: number }>)).map((record) => {
            const Icon = (record.icon ? ICONS[record.icon] : undefined) ?? ICONS[categoryIconKey(record.name, record.name)] ?? FALLBACK_ICON;
            const catServices = liveServices.filter((s) => s.category === record.name);
            const serviceIds = new Set(catServices.map((s) => s.id));
            const pros = liveProviders.filter((p) => {
              if (!(p.services ?? []).some((id) => serviceIds.has(id))) return false;
              if (location?.lat && location?.lng && p.lat && p.lng) {
                try { return haversineKm(location, p) <= 5; } catch { return true; }
              }
              return true;
            }).length;
            return (
              <Link
                key={record.id}
                href={`/services?cat=${encodeURIComponent(record.name)}`}
                className="group card flex flex-col gap-3 p-4 transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[var(--shadow-card-hover)]"
              >
                <span className={`grid h-11 w-11 place-items-center rounded-2xl ${serviceTone(record.name)} text-white shadow-md shadow-black/10 transition group-hover:scale-105`}>
                  <Icon className="h-5 w-5" strokeWidth={2} />
                </span>
                <div>
                  <h3 className="text-[15px] font-extrabold leading-snug text-slate-900 group-hover:text-blue-700">{catLabel(record.name)}</h3>
                  <p className="mt-1 text-[13px] text-slate-600">
                    {catServices.length} {lang === "hi" ? "सेवाएं" : catServices.length === 1 ? "service" : "services"}
                  </p>
                  <p className="text-[13px] font-semibold text-emerald-700">
                    {pros} {lang === "hi" ? "प्रो उपलब्ध" : pros === 1 ? "pro available" : "pros available"}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── popular service tiles ──────────────────────────── */}
      <section className="section-shell py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              {s.popular.heading}
            </h2>
            <p className="mt-1.5 text-slate-600">
              {fill(s.popular.sub, { n: liveServices.length })}
            </p>
          </div>
          <Link
            href="/services"
            className="text-sm font-semibold text-blue-600 hover:underline"
          >
            {s.popular.viewAll}
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {tiles.map((t) => {
            // tile map first (extra ids), then admin-chosen / id-based icon
            const Icon =
              (t.icon ? ICONS[t.icon] : undefined) ??
              TILE_ICONS[t.id] ??
              SERVICE_ICONS[t.id] ??
              FALLBACK_ICON;
            return (
              <Link
                key={t.id}
                href={`/services/${t.id}`}
                className="card group relative flex min-h-[148px] flex-col items-center justify-start gap-2.5 overflow-hidden rounded-2xl p-3.5 text-center transition duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-[var(--shadow-card-hover)] sm:min-h-[156px] sm:p-4"
              >
                {Number(t.premiumPrice) > 0 && (
                  <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-flame-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-flame-600 shadow-sm">
                    <Crown className="h-3 w-3" /> {s.services.premium}
                  </span>
                )}
                {t.image && !failedImages.has(t.id) ? (
                  <Image
                    src={t.image}
                    alt={t.name}
                    width={64}
                    height={64}
                    unoptimized
                    onError={() => setFailedImages((prev) => new Set(prev).add(t.id))}
                    className="h-14 w-14 rounded-xl bg-slate-50 object-contain p-1.5 transition group-hover:scale-105 sm:h-16 sm:w-16"
                  />
                ) : (
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 shadow-sm ring-1 ring-blue-100 transition group-hover:scale-105 group-hover:bg-orange-50 group-hover:text-orange-600 sm:h-16 sm:w-16">
                    <Icon className="h-7 w-7 sm:h-8 sm:w-8" />
                  </span>
                )}
                <span title={t.name}
                  className="line-clamp-3 text-sm font-bold leading-5 text-slate-900 sm:text-[15px]">
                  {tileLabel(t.id, t.name)}
                </span>
                {t.includes && t.includes.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-left">
                    {t.includes.slice(0, 2).map((item, i) => (
                      <li key={i} className="flex items-start gap-1 text-xs leading-5 text-slate-700">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                        <span className="line-clamp-1">{itemLabel(t.id, item, i)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <span className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-slate-900">
                  <IndianRupee className="h-3.5 w-3.5" />{t.price}
                </span>
                <span className="mt-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <span className="inline-flex items-center justify-center rounded-full bg-blue-600 px-3 py-1 text-[10px] font-bold text-white shadow-md shadow-blue-600/30">
                    {s.providers.bookNow}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── how it works: homepage preview mirrors the full guide ── */}
      <section
        id="how-it-works"
        className="relative isolate overflow-hidden border-y border-[#E8E2D6] bg-[#F8F7F3] py-16 sm:py-20"
      >
        <div className="section-shell">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 border border-[#FFCD38] bg-white px-4 py-2 text-[11px] font-bold uppercase tracking-[.16em] text-navy shadow-sm">
              <Sparkles className="h-3.5 w-3.5 text-[#B75000]" />
              {lang === "hi" ? "आपका कामदार सफर" : "YOUR KAAMDAAR JOURNEY"}
            </span>
            <h2 className="mt-4 text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              {lang === "hi" ? "आपका सफर, " : "Your journey in "}
              <span className="text-[#B75000]">{lang === "hi" ? "4 आसान कदमों में" : "4 simple steps"}</span>
            </h2>
            <p className="mt-3 max-w-2xl leading-7 text-slate-600">{s.how.sub}</p>
          </div>

          <div className="mt-10 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-4">
            {s.how.steps.map((step, i) => {
              const Icon = STEPS_ICONS[i] ?? ShieldCheck;
              return (
                <div key={step.title} className="flex items-start gap-3 lg:flex-1 lg:flex-col lg:items-center lg:text-center">
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#1749AA] text-white shadow-md">
                    <Icon className="h-6 w-6" />
                  </span>
                  <div className="lg:mt-3">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#B75000]">
                      {lang === "hi" ? `कदम 0${i + 1}` : `Step 0${i + 1}`}
                    </p>
                    <h3 className="mt-1 text-base font-extrabold text-navy">{step.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-600">{step.body}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-xl border border-[#E8E2D6] bg-white p-5 shadow-sm sm:flex-row sm:px-7">
            <p className="text-center text-sm font-semibold text-slate-700 sm:text-left">
              {lang === "hi" ? "पूरी प्रक्रिया और जरूरी जानकारी जानना चाहते हैं?" : "Want to see the complete process and helpful details?"}
            </p>
            <Link href="/how-it-works" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-navy px-5 py-3 text-sm font-extrabold text-white transition hover:bg-blue-800">
              {lang === "hi" ? "पूरी प्रक्रिया देखें" : "Explore How It Works"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── voice + AI assistant highlight ─────────────────── */}
      <section className="relative overflow-hidden bg-[#EDF7FF] py-16 text-navy sm:py-20">
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-[#FFCD38]/20 blur-3xl" />
        <div className="absolute -bottom-32 right-0 h-80 w-80 rounded-full bg-[#1749AA]/10 blur-3xl" />

        <div className="section-shell relative grid items-center gap-10 lg:grid-cols-2">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 border border-[#FFCD38] bg-white px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-navy">
              <Mic className="h-3.5 w-3.5 text-[#B75000]" />
              {s.voice.eyebrow}
            </span>
            <h2 className="mt-5 text-3xl font-extrabold leading-tight text-navy sm:text-4xl">
              {s.voice.heading}
            </h2>
            <p className="mt-4 max-w-xl text-base leading-7 text-slate-600">
              {s.voice.sub}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => openVoiceAssistant(true)}
                className="btn-accent px-7 py-3 text-base"
              >
                <Mic className="h-4 w-4" /> {s.voice.cta}
              </button>
              <span className="flex items-center gap-1.5 border border-[#DCE3ED] bg-white px-3.5 py-2 text-xs font-semibold text-navy">
                <MessageCircleQuestion className="h-3.5 w-3.5 text-[#B75000]" />
                {s.voice.worksIn}
              </span>
            </div>

            <dl className="mt-8 grid max-w-md grid-cols-3 gap-3">
              {[
                { value: onlinePros, label: lang === "hi" ? "ऑनलाइन प्रो" : "Pros online" },
                { value: liveServices.length, label: lang === "hi" ? "सेवाएं" : "Services" },
                { value: serviceAreas, label: lang === "hi" ? "क्षेत्र" : "Areas" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-[#DCE3ED] bg-white px-3 py-2.5 text-center"
                >
                  <dt className="text-xl font-extrabold tabular-nums text-navy">{item.value}</dt>
                  <dd className="mt-0.5 text-[11px] font-semibold text-slate-500">{item.label}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="grid gap-4">
            {s.voice.cards.map((c, i) => {
              const Icon = VOICE_CARD_ICONS[i];
              return (
                <div
                  key={c.title}
                  className="flex items-start gap-4 rounded-xl border border-[#DCE3ED] bg-white p-5 transition hover:border-[#FFCD38]"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-flame text-navy">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-bold text-navy">{c.title}</p>
                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      {c.body}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── verified professionals ─────────────────────────── */}
      <section className="section-shell bg-offwhite py-14">
        <div className="grid items-center gap-8 lg:grid-cols-2">
          <div className="card relative overflow-hidden border-[#DCE3ED] bg-[#EDF7FF] p-8 text-navy">
            <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[#FFCD38]/30 blur-2xl" />
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-flame text-navy">
              <BadgeCheck className="h-7 w-7" />
            </span>
            <p className="mt-5 text-3xl font-extrabold leading-tight text-navy">
              {lang === "hi" ? (
                <>
                  प्रशिक्षित, वेरिफाइड
                  <br />
                  कामदार प्रो
                </>
              ) : (
                <>
                  Trained, verified
                  <br />
                  Kaamdaar Pros
                </>
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {s.verified.checks.map((chip) => (
                <span
                  key={chip}
                  className="border border-[#DCE3ED] bg-white px-3 py-1.5 text-xs font-semibold text-navy"
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              {s.verified.heading}
            </h2>
            <p className="mt-2 text-slate-500">{s.verified.sub}</p>
            <ul className="mt-5 space-y-3">
              {s.verified.checks.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-2.5 font-semibold text-slate-700"
                >
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-green-50">
                    <BadgeCheck className="h-4 w-4 text-green-600" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <Link href="/services" className="btn-accent mt-7 px-7 py-3 text-base">
              {s.verified.cta} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── live numbers — real rows, refreshed while the page is open ── */}
      <LiveStats />

      {/* ── testimonials ───────────────────────────────────── */}
      <section className="section-shell py-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">
            {s.testimonials.heading}
          </h2>
          <Link
            href="/help"
            className="text-sm font-semibold text-blue-600 hover:underline"
          >
            {s.testimonials.viewAll}
          </Link>
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {testimonials.map((t, i) => (
            <figure key={t.name} className="card p-6">
              <div className="flex gap-0.5">
                {Array.from({ length: 5 }).map((_, k) => (
                  <Star
                    key={k}
                    className="h-4 w-4 fill-amber-400 text-amber-400"
                  />
                ))}
              </div>
              <blockquote className="mt-3 text-sm leading-6 text-slate-600">
                “{s.testimonials.quotes[i]}”
              </blockquote>
              <figcaption className="mt-4 flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
                  {t.name
                    .split(" ")
                    .map((n) => n[0])
                    .join("")}
                </span>
                <span className="text-sm">
                  <span className="block font-bold text-slate-900">{t.name}</span>
                  <span className="block text-xs text-slate-400">{t.place}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* ── nearby areas and available providers ──────────── */}
      <AreasWeServe />
    </div>
  );
}
