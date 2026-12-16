"use client";

import { useLang } from "../lib/i18n";

/** Services page banner — reads the current language. */
export default function ServicesHero() {
  const { s } = useLang();
  return (
    <section className="relative isolate overflow-hidden bg-navy py-16 text-white sm:py-20">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(59,130,246,.22),transparent_38%),radial-gradient(circle_at_80%_80%,rgba(242,138,27,.18),transparent_34%)]" />
      <div className="section-shell relative text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-normal uppercase tracking-[.18em] text-flame-300 backdrop-blur">
          ✦ {s.services.heroBadge}
        </span>
        <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-normal tracking-tight text-white sm:text-5xl lg:text-6xl">
          {s.services.heroTitle}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-8 text-blue-100 sm:text-lg">
          {s.services.heroSub}
        </p>
      </div>
    </section>
  );
}
