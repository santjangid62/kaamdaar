"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MapPin, Search } from "lucide-react";
import { useLang } from "../lib/i18n";
import { useApp } from "./AppProvider";

/**
 * Hero search bar — location chip, search field and blue Search Services CTA
 * inside a white rounded card, as in the Stitch home design.
 */
export default function HeroSearch() {
  const router = useRouter();
  const { s, lang } = useLang();
  const { location } = useApp();
  const [q, setQ] = useState("");
  const place = location?.label || location?.city || (lang === "hi" ? "वैशाली नगर, जयपुर" : "Vaishali Nagar, Jaipur");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const term = q.trim();
    router.push(`/services${term ? `?q=${encodeURIComponent(term)}` : ""}`);
  }

  return (
    <form
      onSubmit={submit}
      className="flex w-full flex-col gap-2.5 rounded-2xl border border-[#C9D9EC] bg-white p-2.5 shadow-xl shadow-black/20 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 shrink-0 items-center gap-2 rounded-xl bg-sky px-3 py-2.5 text-navy sm:w-52">
        <MapPin className="h-[18px] w-[18px] shrink-0 text-primary" />
        <span className="truncate text-xs font-semibold">{place}</span>
      </div>
      <div className="relative flex min-w-0 flex-1 items-center">
        <Search className="pointer-events-none absolute left-3 h-5 w-5 text-[#5A687B]" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={s.hero.searchPlaceholder}
          aria-label={s.hero.searchAria}
          size={1}
          className="min-w-0 w-full border-0 bg-transparent py-2.5 pl-10 pr-3 text-sm text-[#071B30] outline-none placeholder:text-[#5A687B] focus:ring-0"
        />
      </div>
      <button type="submit" className="btn-blue shrink-0 px-6 py-2.5">
        {s.hero.search}
      </button>
    </form>
  );
}
