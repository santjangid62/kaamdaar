"use client";

import { useLang } from "../lib/i18n";
import { useApp } from "./AppProvider";

/** Services page banner — navy catalog header, reads the current language. */
export default function ServicesHero() {
  const { s, lang } = useLang();
  const { location } = useApp();
  const place = location?.label || (lang === "hi" ? "जयपुर" : "Jaipur");
  return (
    <section className="border-b border-navy-700 bg-navy py-10 text-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 sm:px-6">
        <span className="text-xs font-semibold uppercase tracking-wide text-amber-100">
          {place.toUpperCase()}
        </span>
        <h1 className="text-3xl font-bold leading-10 tracking-tight text-white sm:text-[32px]">
          {s.services.heroTitle}
        </h1>
        <p className="max-w-2xl text-sm text-lightblue">{s.services.heroSub}</p>
        <p className="mt-1 text-xs font-medium text-lightblue">
          {lang === "hi"
            ? "पारदर्शी फिक्स रेट • 5% GST • वेरिफाइड प्रोफेशनल"
            : "Transparent fixed rates • 5% GST • Verified professionals"}
        </p>
      </div>
    </section>
  );
}
