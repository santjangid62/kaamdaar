"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, MapPin, ShieldCheck } from "lucide-react";
import type { Service } from "../lib/types";
import { PriceMeta } from "./ServiceTabs";
import { useLang, useServiceLabels } from "../lib/i18n";
import { useApp } from "./AppProvider";
import LocationButton from "./LocationButton";

/** Right rail of the service detail page — rate, date/time pick, Book Now. */
export default function BookingBox({
  service,
  tier = "regular",
}: {
  service: Service;
  /** Premium shows and books the Premium rate; the rest of the flow is the same. */
  tier?: "regular" | "premium";
}) {
  const { lang, s } = useLang();
  const { location, user } = useApp();
  const profileComplete = !!user?.firstName?.trim();
  const locale = lang === "hi" ? "hi-IN" : "en-IN";
  const labels = useServiceLabels();
  const includes = labels(service).includes;

  const dates = useMemo(() => {
    const list: { value: string; label: string }[] = [];
    const now = new Date();
    for (let i = 0; i < 5; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      list.push({
        value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` ,
        label:
          i === 0
            ? s.detail.today
            : d.toLocaleDateString(locale, {
                weekday: "short",
                day: "numeric",
                month: "short",
              }),
      });
    }
    return list;
  }, [locale, s.detail.today]);

  const [mode, setMode] = useState<"instant" | "scheduled">("instant");
  const [date, setDate] = useState(dates[0].value);
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<Array<{ start: string; end: string; availableProviderCount: number }>>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState("");

  useEffect(() => {
    let cancelled = false;
    // Start the lookup after mount; the state updates must not run in the
    // effect body.
    const start = window.setTimeout(() => {
      if (!location) {
        setSlots([]);
        setTime("");
        setSlotsError(s.booking.selectLocation);
        return;
      }
      setSlotsLoading(true);
      setSlotsError("");
      const query = new URLSearchParams({ serviceId: service.id, date, lat: String(location.lat), lng: String(location.lng) });
      void fetch(`/api/booking-slots?${query.toString()}`)
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error ?? s.booking.slotsApiFail);
          return data as { slots?: Array<{ start: string; end: string; availableProviderCount: number }> };
        })
        .then((data) => {
          if (cancelled) return;
          const nextSlots = data.slots ?? [];
          setSlots(nextSlots);
          setTime((current) => nextSlots.some((slot) => slot.start === current) ? current : (nextSlots[0]?.start ?? ""));
          if (!nextSlots.length) setSlotsError(s.booking.noSlots);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setSlots([]);
          setTime("");
          setSlotsError(error instanceof Error ? error.message : s.booking.slotsLoadFail);
        })
        .finally(() => { if (!cancelled) setSlotsLoading(false); });
    }, 0);
    return () => { cancelled = true; window.clearTimeout(start); };
  }, [service.id, date, location]);

  const instantDate = dates[0].value;
  const bookingHref = mode === "instant"
    ? `/services/${service.id}/providers?date=${encodeURIComponent(instantDate)}&time=${encodeURIComponent("ASAP")}${tier === "premium" ? "&tier=premium" : ""}`
    : `/services/${service.id}/providers?date=${encodeURIComponent(date)}&time=${encodeURIComponent(time)}${tier === "premium" ? "&tier=premium" : ""}`;
  // Booking needs an account: send guests to login first and bring them back
  // to this exact booking step after login.
  const href = !user
    ? `/login?next=${encodeURIComponent(bookingHref)}`
    : profileComplete
      ? bookingHref
      : `/dashboard?setup=1&next=${encodeURIComponent(bookingHref)}`;

  return (
    <div className="card sticky top-24 p-6">
      <PriceMeta service={service} tier={tier} />

      <div className="mt-5 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setMode("instant")} className={`rounded-xl border px-3 py-2 text-sm font-normal transition ${mode === "instant" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}>{s.booking.instantCta}</button>
        <button type="button" onClick={() => setMode("scheduled")} className={`rounded-xl border px-3 py-2 text-sm font-normal transition ${mode === "scheduled" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}>{s.booking.scheduledCta}</button>
      </div>

      <div className="mt-5">
        <h2 className="flex items-center gap-2 text-sm font-normal uppercase tracking-wide text-green-700">
          <Check className="h-4 w-4" /> {s.detail.includes}
        </h2>
        <ul className="mt-2.5 space-y-1.5">
          {includes.slice(0, 4).map((i) => (
            <li key={i} className="flex gap-2 text-sm text-slate-600">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
              {i}
            </li>
          ))}
        </ul>
      </div>

      {mode === "scheduled" && (
      <div className="mt-5">
        <h3 className="text-sm font-normal text-slate-900">{s.detail.selectDate}</h3>
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          {dates.map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => setDate(d.value)}
              className={`rounded-lg border px-1 py-2 text-[11px] font-normal leading-4 transition ${
                date === d.value
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-blue-300"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
      )}
      {mode === "scheduled" && (
      <div className="mt-4">
        <h3 className="text-sm font-normal text-slate-900">{s.detail.selectTime}</h3>
        {!location && <div className="mt-2"><LocationButton variant="inline" /></div>}
        {slotsLoading ? (
          <p className="mt-2 text-xs text-slate-500">Checking provider availability…</p>
        ) : slotsError ? (
          <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{slotsError}</p>
        ) : (
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {slots.map((slot) => (
              <button
                key={slot.start}
                type="button"
                onClick={() => setTime(slot.start)}
                className={`rounded-lg border px-1 py-2 text-xs font-normal transition ${
                  time === slot.start
                    ? "border-flame bg-flame text-navy"
                    : "border-slate-200 bg-white text-slate-600 hover:border-flame-400"
                }`}
              >
                <span className="block">{slot.start}</span>
                <span className="block text-[9px] opacity-70">{slot.availableProviderCount} Pros</span>
              </button>
            ))}
          </div>
        )}
      </div>

      )}
      {user && !profileComplete ? (
        <div className="mt-5 space-y-2">
          <button type="button" disabled className="btn-accent mt-0 w-full py-3 text-base opacity-50 cursor-not-allowed">
            {s.detail.bookNow}
          </button>
          <p className="text-xs text-amber-800">
            Complete your profile first to book.{" "}
            <Link href="/dashboard?setup=1" className="font-normal underline">Complete profile</Link>
          </p>
        </div>
      ) : (
        <Link href={href} aria-disabled={mode === "scheduled" && (!time || slotsLoading)} className={`btn-accent mt-5 w-full py-3 text-base ${!time || slotsLoading ? "pointer-events-none opacity-50" : ""}`}>
          {s.detail.bookNow}
        </Link>
      )}

      <ul className="mt-4 space-y-2 text-xs text-slate-500">
        <li className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-green-600" /> {s.detail.trained}
        </li>
        <li className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-blue-600" /> {s.detail.nearbyNote}
        </li>
      </ul>

      <p className="mt-4 rounded-xl bg-flame-50 p-3 text-xs leading-5 text-amber-800">
        {s.detail.priceNote}
      </p>
    </div>
  );
}
