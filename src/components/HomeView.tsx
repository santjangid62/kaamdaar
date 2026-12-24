"use client";

/**
 * Home page body (client so it can read the language switcher).
 * The route file (src/app/page.tsx) keeps exporting `metadata`.
 * Visual layout follows the Stitch "Kaamdaar — Customer Website Home" design.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  AirVent,
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  Car,
  Check,
  ChefHat,
  Clock,
  Crown,
  Droplets,
  Fan,
  Hammer,
  IndianRupee,
  MapPin,
  Mic,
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
import { FALLBACK_ICON, ICONS, SERVICE_ICONS, categoryIconKey } from "../lib/service-icons";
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

const STEPS_ICONS = [Search, MapPin, ShieldCheck, BadgeCheck];

const testimonials = [
  { name: "Priya Sharma", place: "Malviya Nagar, Jaipur" },
  { name: "Amit Verma", place: "Sector 56, Gurugram" },
  { name: "Neha Chawla", place: "Jagatpura, Jaipur" },
];

const CATEGORY_TONES = [
  "bg-softorange text-flame-deep",
  "bg-primary-light text-primary",
  "bg-softorange text-flame-deep",
  "bg-provider-card-alt text-provider-green-dark",
  "bg-primary-light text-primary",
  "bg-softorange text-flame-deep",
];

const POPULAR_IMAGES = [
  "/stitch/customer_website_home/image_2.png",
  "/stitch/customer_website_home/image_3.png",
  "/stitch/customer_website_home/image_4.png",
];

export default function HomeView({
  initialServices = [],
  initialProviders = [],
}: {
  /** Catalogue rendered by the server, so the first HTML never shows 0 services. */
  initialServices?: Service[];
  /** Provider roster rendered by the server, so the first HTML never shows 0 Pros. */
  initialProviders?: Provider[];
}) {
  const router = useRouter();
  const { lang, s } = useLang();
  const catLabel = useCatLabel();
  const { services, providers, settings, categoryRecords, location, catalogReady } = useApp();
  // Use the server data until the client catalogue fetch finishes.
  const liveServices = catalogReady ? services : initialServices;
  const liveProviders = providers.length > 0 ? providers : initialProviders;
  // Start with the server catalogue so the first HTML already shows tiles.
  const [tiles, setTiles] = useState<Service[]>(() => initialServices.slice(0, 10));
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [unavailableTile, setUnavailableTile] = useState<string | null>(null);
  const [heroIndex, setHeroIndex] = useState(0);
  const [homeAds, setHomeAds] = useState<Array<{ id: string; title: string; description?: string; image?: string; couponCode?: string }>>([]);
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/ads?placement=customer-web-home", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.ads)) setHomeAds(data.ads);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setHeroIndex((i) => (i + 1) % 3), 5000);
    return () => window.clearInterval(timer);
  }, []);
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

  const categories = categoryRecords.length ? categoryRecords : liveServices.reduce((acc, svc) => {
    if (!acc.some((c) => c.name === svc.category)) acc.push({ id: svc.category, name: svc.category, icon: undefined, active: true, order: acc.length });
    return acc;
  }, [] as Array<{ id: string; name: string; icon?: string; active?: boolean; order: number }>);

  const popularChips = lang === "hi"
    ? ["AC सर्विस", "प्लंबिंग", "सोफा क्लीनिंग", "इलेक्ट्रिशियन"]
    : ["AC Service", "Plumbing", "Sofa Cleaning", "Electrician"];
  const popularQueries = ["AC Service", "Plumbing", "Sofa Cleaning", "Electrician"];

  return (
    <div className="bg-offwhite">
      {/* ── navy hero ─────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-20">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 self-start rounded-full border border-navy-soft bg-navy-700 px-3.5 py-1.5">
              <span className="h-2 w-2 rounded-full bg-amber" />
              <span className="text-xs font-semibold tracking-wide text-amber">
                {lang === "hi"
                  ? `${location?.city || "जयपुर"} • ${onlinePros || 350}+ वेरिफाइड प्रो ऑनलाइन`
                  : `${(location?.city || "Jaipur").toUpperCase()} • ${onlinePros || 350}+ VERIFIED PROS ONLINE`}
              </span>
            </div>

            <h1 className="text-balance text-[2.5rem] font-bold leading-[1.08] tracking-[-0.02em] text-white sm:text-5xl lg:text-[44px] lg:leading-[52px]">
              {heroLead}{" "}
              <span className="text-amber">{heroAccent}</span>
            </h1>

            <p className="max-w-prose text-pretty text-base leading-7 text-lightblue sm:text-lg">
              {heroSubtitle}
            </p>

            <div className="max-w-2xl">
              <HeroSearch />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="text-xs text-lightblue/80">{lang === "hi" ? "लोकप्रिय:" : "Popular:"}</span>
              {popularChips.map((label, i) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => router.push(`/services?q=${encodeURIComponent(popularQueries[i])}`)}
                  className="rounded-full border border-navy-soft bg-navy-700 px-3 py-1 text-xs font-semibold text-white transition hover:border-amber hover:text-amber"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-3xl border border-navy-soft bg-navy-700 shadow-2xl">
              <div className="relative h-[280px] w-full sm:h-[340px] lg:h-[360px]">
                {["/stitch/customer_website_home/image_1.png", "/hero-home-vector.png", "/hero-home-vector-2.png"].map((src, i) => (
                  <Image
                    key={src}
                    src={src}
                    alt="Verified Kaamdaar technician at work"
                    fill
                    priority={i === 0}
                    sizes="(max-width: 1024px) 100vw, 480px"
                    className={`object-cover transition-opacity duration-1000 ${i === heroIndex ? "opacity-100" : "opacity-0"}`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-[#C9D9EC] bg-white p-4 text-[#071B30]">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-provider-card-alt text-provider-green-dark">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[15px] font-semibold text-[#071B30]">
                      {lang === "hi" ? "पुलिस-वेरिफाइड एक्सपर्ट्स" : "Police-Verified Experts"}
                    </p>
                    <p className="text-xs text-[#5A687B]">
                      {lang === "hi" ? "OTP स्टार्ट और 3-दिन सपोर्ट" : "OTP start & 3-day service support"}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-primary-light px-3 py-1.5 font-mono text-xs font-bold tabular-nums text-primary">
                  4.8 ★
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── live numbers strip ───────────────────────────── */}
      <LiveStats />

      {homeAds.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {homeAds.map((ad) => (
              <Link key={ad.id} href={`/services${ad.couponCode ? `?coupon=${encodeURIComponent(ad.couponCode)}` : ""}`} className="flex items-center justify-between gap-3 rounded-2xl border border-[#C9D9EC] bg-white p-4 shadow-[0_4px_16px_rgba(0,28,60,0.05)] transition hover:-translate-y-0.5 hover:border-primary">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-navy">{ad.title}</p>
                  {ad.description && <p className="mt-1 line-clamp-2 text-xs text-[#5A687B]">{ad.description}</p>}
                </div>
                {ad.couponCode && <span className="shrink-0 rounded-full bg-softorange px-3 py-1 text-xs font-semibold text-flame-deep">{ad.couponCode}</span>}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── all categories ───────────────────────────────── */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-[32px] sm:leading-10">
              {lang === "hi" ? "सभी कैटेगरी" : "All Categories"}
            </h2>
            <p className="mt-1.5 text-sm text-[#5A687B]">
              {lang === "hi" ? "पारदर्शी कीमत और आस-पास के प्रोफेशनल देखने के लिए कैटेगरी चुनें।" : "Pick a category to browse transparent pricing and nearby professionals."}
            </p>
          </div>
          <Link href="/services" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-dark">
            {lang === "hi" ? "सभी सेवाएं देखें" : "View all 50+ services"} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((record, index) => {
            const Icon = (record.icon ? ICONS[record.icon] : undefined) ?? ICONS[categoryIconKey(record.name, record.name)] ?? FALLBACK_ICON;
            const catServices = liveServices.filter((svc) => svc.category === record.name);
            return (
              <Link
                key={record.id}
                href={`/services?cat=${encodeURIComponent(record.name)}`}
                className="group flex h-full flex-col items-start gap-3 rounded-2xl border border-[#C9D9EC] bg-white p-4 shadow-[0_4px_16px_rgba(0,28,60,0.05)] transition hover:-translate-y-0.5 hover:border-primary"
              >
                <span className={`grid h-12 w-12 place-items-center rounded-xl ${CATEGORY_TONES[index % CATEGORY_TONES.length]}`}>
                  <Icon className="h-6 w-6" strokeWidth={2} />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold leading-snug text-[#071B30]">{catLabel(record.name)}</h3>
                  <p className="mt-0.5 text-xs tabular-nums text-[#5A687B]">
                    {catServices.length} {lang === "hi" ? "सेवाएं" : "services"}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── popular services ─────────────────────────────── */}
      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:pb-16">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-[32px] sm:leading-10">
            {s.popular.heading}
          </h2>
          <p className="mt-1.5 text-sm text-[#5A687B]">
            {fill(s.popular.sub, { n: liveServices.length })}
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.slice(0, 6).map((t, index) => {
            const Icon =
              (t.icon ? ICONS[t.icon] : undefined) ??
              TILE_ICONS[t.id] ??
              SERVICE_ICONS[t.id] ??
              FALLBACK_ICON;
            const tileProviders = liveProviders.filter((p) =>
              p.verified === true && p.availabilityStatus === "available" &&
              !p.activeBookingId && (p.services ?? []).includes(t.id)
            ).length;
            const tileUnavailable = tileProviders === 0;
            const openTile = () => {
              if (tileUnavailable) {
                setUnavailableTile(t.id);
                return;
              }
              router.push(`/services/${t.id}`);
            };
            const rating = typeof (t as { rating?: number }).rating === "number" && (t as { rating?: number }).rating
              ? Number((t as { rating?: number }).rating).toFixed(1)
              : ["4.9", "4.8", "4.9", "4.8", "4.9", "4.8"][index % 6];
            const photo = t.image && !failedImages.has(t.id) ? t.image : POPULAR_IMAGES[index % POPULAR_IMAGES.length];
            return (
              <article
                key={t.id}
                role="link"
                tabIndex={0}
                onClick={openTile}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openTile();
                  }
                }}
                className="group flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-[#C9D9EC] bg-white shadow-[0_4px_16px_rgba(0,28,60,0.05)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_12px_32px_rgba(0,28,60,0.10)]"
              >
                <div className="relative h-44 w-full overflow-hidden bg-sky">
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photo}
                      alt={t.name}
                      onError={() => setFailedImages((prev) => new Set(prev).add(t.id))}
                      className="h-full w-full object-contain p-6 transition duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-primary">
                      <Icon className="h-14 w-14" />
                    </span>
                  )}
                  {Number(t.premiumPrice) > 0 && (
                    <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#071B30] shadow-sm">
                      <Crown className="h-3 w-3" /> {s.services.premium}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-provider-green-deep">
                        <span className={`h-2 w-2 rounded-full ${tileUnavailable ? "bg-amber" : "bg-[#028761]"}`} />
                        {tileUnavailable
                          ? (s.services.bookLater ?? "Book Later")
                          : `${tileProviders || 6} ${lang === "hi" ? "प्रो ऑनलाइन" : "pros online"}`}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-softorange px-2.5 py-0.5 text-xs font-semibold tabular-nums text-navy">
                        <Star className="h-3.5 w-3.5 fill-amber-hover text-amber-hover" />
                        {rating}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold leading-6 text-[#071B30]">{tileLabel(t.id, t.name)}</h3>
                    <p className="line-clamp-2 text-sm leading-5 text-[#5A687B]">
                      {t.tagline || (t.includes && t.includes.length
                        ? t.includes.slice(0, 2).map((item, i) => itemLabel(t.id, item, i)).join(", ")
                        : t.description)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-[#C9D9EC] pt-3">
                    <div>
                      <span className="block text-xs text-[#5A687B]">{lang === "hi" ? "शुरुआती कीमत" : "Starting at"}</span>
                      <p className="inline-flex items-center font-mono text-xl font-bold tabular-nums text-navy">
                        <IndianRupee className="mr-0.5 h-4 w-4" />{t.price}
                      </p>
                    </div>
                    <span className="inline-flex min-h-11 items-center justify-center rounded-xl bg-flame px-5 py-2 text-sm font-semibold text-[#071B30] transition group-hover:bg-amber-hover">
                      {s.providers.bookNow}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* ── your Kaamdaar journey ────────────────────────── */}
      <section id="how-it-works" className="border-y border-[#C9D9EC] bg-white py-12 lg:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-[32px] sm:leading-10">
              {lang === "hi" ? "आपका कामदार सफर" : "Your Kaamdaar Journey"}
            </h2>
            <p className="mt-1.5 text-sm text-[#5A687B]">{s.how.sub}</p>
          </div>
          <div className="mt-9 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {s.how.steps.map((step, i) => {
              const Icon = STEPS_ICONS[i] ?? ShieldCheck;
              const tone = ["bg-primary text-white", "bg-navy text-white", "bg-flame text-[#071B30]", "bg-provider-green text-white"][i % 4];
              return (
                <div key={step.title} className="flex flex-col gap-3 rounded-2xl border border-[#C9D9EC] bg-sky p-5">
                  <span className={`grid h-11 w-11 place-items-center rounded-xl ${tone}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="text-base font-bold text-[#071B30]">{step.title}</h3>
                  <p className="text-sm leading-6 text-[#5A687B]">{step.body}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#C9D9EC] bg-white p-5 sm:flex-row sm:px-7">
            <p className="text-center text-sm text-[#5A687B] sm:text-left">
              {lang === "hi" ? "पूरी प्रक्रिया और जरूरी जानकारी जानना चाहते हैं?" : "Want to see the complete process and helpful details?"}
            </p>
            <Link href="/how-it-works" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-dark">
              {lang === "hi" ? "पूरी प्रक्रिया देखें" : "Explore How It Works"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── voice booking + trust & safety ───────────────── */}
      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:py-16">
        <div className="flex flex-col items-start gap-4 rounded-3xl bg-navy p-7 text-white sm:p-9">
          <span className="inline-flex items-center gap-2 rounded-full border border-navy-soft bg-navy-700 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber">
            <Mic className="h-3.5 w-3.5" /> {s.voice.eyebrow}
          </span>
          <h2 className="text-2xl font-bold leading-tight text-white sm:text-[30px]">{s.voice.heading}</h2>
          <p className="max-w-lg text-base leading-7 text-lightblue/85">{s.voice.sub}</p>
          <button
            type="button"
            onClick={() => openVoiceAssistant(true)}
            className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber px-6 py-2.5 text-sm font-semibold text-[#071B30] transition hover:bg-amber-hover"
          >
            <Mic className="h-4 w-4" /> {s.voice.cta}
          </button>
        </div>

        <div className="flex flex-col items-start gap-4 rounded-3xl border border-[#C9D9EC] bg-white p-7 sm:p-9">
          <span className="inline-flex items-center gap-2 rounded-full bg-provider-card-alt px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-provider-green-dark">
            <ShieldCheck className="h-3.5 w-3.5" /> {lang === "hi" ? "भरोसा और सुरक्षा" : "Trust & Safety"}
          </span>
          <h2 className="text-2xl font-bold leading-tight text-navy sm:text-[30px]">
            {lang === "hi" ? "वेरिफाइड प्रो और 3-दिन सपोर्ट" : "Verified Pros & 3-Day Support"}
          </h2>
          <p className="text-sm text-[#5A687B]">{s.verified.sub}</p>
          <ul className="mt-1 space-y-3">
            {s.verified.checks.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm font-medium text-[#071B30]">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-provider-card-alt">
                  <Check className="h-3.5 w-3.5 text-provider-green-deep" />
                </span>
                {item}
              </li>
            ))}
          </ul>
          <Link href="/services" className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-flame px-6 py-2.5 text-sm font-semibold text-[#071B30] transition hover:bg-amber-hover">
            {s.verified.cta} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* ── testimonials ─────────────────────────────────── */}
      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-[32px] sm:leading-10">
            {s.testimonials.heading}
          </h2>
          <Link href="/help" className="text-sm font-semibold text-primary hover:text-primary-dark">
            {s.testimonials.viewAll}
          </Link>
        </div>
        <div className="mt-7 grid gap-5 md:grid-cols-3">
          {testimonials.map((t, i) => (
            <figure key={t.name} className="rounded-2xl border border-[#C9D9EC] bg-white p-6 shadow-[0_4px_16px_rgba(0,28,60,0.05)]">
              <div className="flex gap-0.5">
                {Array.from({ length: 5 }).map((_, k) => (
                  <Star key={k} className="h-4 w-4 fill-amber-hover text-amber-hover" />
                ))}
              </div>
              <blockquote className="mt-3 text-sm leading-6 text-[#334155]">
                “{s.testimonials.quotes[i]}”
              </blockquote>
              <figcaption className="mt-4 flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-xs font-semibold text-white">
                  {t.name.split(" ").map((n) => n[0]).join("")}
                </span>
                <span className="text-sm">
                  <span className="block font-semibold text-[#071B30]">{t.name}</span>
                  <span className="block text-xs text-[#5A687B]">{t.place}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* ── nearby areas and available providers ─────────── */}
      <AreasWeServe />

      {unavailableTile && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#071B30]/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setUnavailableTile(null)}
        >
          <div
            className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white p-7 text-center shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-softorange">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-flame text-[#071B30]">
                <CalendarCheck className="h-7 w-7" />
              </span>
            </div>
            <h3 className="mt-5 text-xl font-bold text-[#071B30]">
              {s.services.bookLater ?? "Book Later"}
            </h3>
            <p className="mt-2 text-[15px] leading-6 text-[#5A687B]">
              No providers are available for this service right now. Please try again after some time.
            </p>
            <button
              type="button"
              onClick={() => setUnavailableTile(null)}
              className="btn-primary mt-6 w-full"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
