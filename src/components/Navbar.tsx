"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Languages,
  LogIn,
  LogOut,
  Menu,
  Mic,
  User as UserIcon,
  X,
} from "lucide-react";
import { useApp } from "./AppProvider";
import { useLang } from "../lib/i18n";
import { openVoiceAssistant } from "../lib/assistant";
import LocationButton from "./LocationButton";

function LanguageSwitcher() {
  const { lang, setLang, s } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="group relative flex items-center gap-1 px-2 py-1.5 text-sm font-normal text-slate-700 transition-colors hover:text-[#1749AA] after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[2px] after:origin-left after:scale-x-0 after:bg-[#FFCD38] after:transition-transform after:duration-300 hover:after:scale-x-100"
        title={s.nav.language}
        aria-expanded={open}
      >
        <Languages className="h-4 w-4" />
        {lang === "en" ? "EN" : "हि"}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-36 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          {(["en", "hi"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => {
                setLang(l);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between px-3.5 py-2.5 text-sm transition hover:bg-blue-50 ${
                lang === l ? "font-normal text-blue-700" : "font-normal text-slate-700"
              }`}
            >
              {l === "en" ? "English" : "हिंदी"}
              {lang === l && <span className="h-1.5 w-1.5 rounded-full bg-flame" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, ready, logout, settings } = useApp();
  const { s } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);

  const links = [
    { href: "/", label: s.nav.home },
    { href: "/services", label: s.nav.services },
    { href: "/how-it-works", label: s.nav.howItWorks },
    { href: "/about", label: s.nav.about },
    { href: "/help", label: s.nav.help },
  ];
  const siteName = settings.site_name?.trim() || "Kaamdaar";

  return (
    <header className="sticky top-0 z-50 border-b border-[#DCE3ED] bg-white/95 shadow-[0_10px_30px_-24px_rgba(0,28,60,0.45)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="group flex shrink-0 items-center gap-2">
          <Image
            src="/kaamdaar-icon.png"
            alt={siteName}
            width={36}
            height={36}
            className="h-9 w-9 rounded-xl ring-1 ring-[#DCE3ED] transition duration-300 group-hover:scale-105 group-hover:ring-[#FFCD38]"
            priority
          />
          <span className="text-lg font-normal tracking-tight text-navy transition-colors group-hover:text-[#1749AA]">{siteName}</span>
        </Link>

        {/* Desktop navigation — always visible on larger screens. */}
        <nav className="hidden items-center gap-6 md:flex">
          {links.map((l) => {
            const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`relative py-1 text-sm font-normal transition-colors after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[2px] after:origin-left after:rounded-full after:bg-[#FFCD38] after:transition-transform after:duration-300 hover:text-[#1749AA] hover:after:scale-x-100 ${active ? "text-[#0B4479] after:scale-x-100" : "text-slate-700 after:scale-x-0"}`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        {/* Desktop controls — visible on larger screens. */}
        <div className="hidden items-center gap-2 md:flex">
          <LocationButton variant="inline" />
          <button
            type="button"
            onClick={() => openVoiceAssistant(true)}
            className="group relative flex items-center gap-1.5 px-2 py-1.5 text-sm font-normal text-slate-700 transition-colors hover:text-[#1749AA] after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[2px] after:origin-left after:scale-x-0 after:bg-[#FFCD38] after:transition-transform after:duration-300 hover:after:scale-x-100"
          >
            <Mic className="h-4 w-4 text-[#B75000] transition-transform duration-300 group-hover:-rotate-12" /> {s.nav.voice}
          </button>
          <LanguageSwitcher />
          {ready && user ? (
            <>
              <Link
                href="/dashboard"
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-normal text-slate-700 transition hover:bg-slate-100 hover:text-blue-700"
              >
                {ready && user?.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.photo} alt="My profile" className="h-8 w-8 rounded-full object-cover ring-1 ring-slate-200" />
                ) : (
                  <UserIcon className="h-4 w-4" />
                )}
              </Link>
              <button
                type="button"
                onClick={() => {
                  logout();
                  router.push("/");
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-normal text-red-600 transition hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" /> {s.nav.logout}
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-none bg-navy px-4 py-2 text-sm font-normal text-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-[#1749AA] hover:shadow-md"
            >
              {s.nav.login}
            </Link>
          )}
        </div>

        {/* Mobile hamburger. */}
        <button
          type="button"
          className="rounded-lg p-2 text-slate-700 transition hover:bg-slate-100 md:hidden"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Menu"
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-slate-100 bg-white px-4 py-4">
          <div className="mx-auto flex max-w-7xl flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <LocationButton variant="inline" />
              <button
                type="button"
                onClick={() => {
                  openVoiceAssistant(true);
                  setMenuOpen(false);
                }}
                className="flex items-center gap-1.5 px-2 py-1.5 text-sm font-normal text-slate-700 transition-colors hover:text-[#1749AA]"
              >
                <Mic className="h-4 w-4 text-[#B75000]" /> {s.nav.voice}
              </button>
              <LanguageSwitcher />
            </div>

            <nav className="flex flex-col gap-1">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-2 py-2 text-sm font-normal text-slate-700 transition hover:bg-slate-100 hover:text-blue-700"
                >
                  {l.label}
                </Link>
              ))}
            </nav>

            {ready && user ? (
              <div className="flex flex-col gap-1 border-t border-slate-100 pt-3">
                <Link
                  href="/dashboard"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-normal text-slate-700 transition hover:bg-slate-100 hover:text-blue-700"
                >
                  {ready && user?.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={user.photo} alt="My profile" className="h-8 w-8 rounded-full object-cover ring-1 ring-slate-200" />
                  ) : (
                    <UserIcon className="h-4 w-4" />
                  )}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    setMenuOpen(false);
                    router.push("/");
                  }}
                  className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-normal text-red-600 transition hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" /> {s.nav.logout}
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="mt-1 rounded-none bg-navy px-4 py-2.5 text-center text-sm font-normal text-white transition hover:bg-[#1749AA]"
              >
                {s.nav.login}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
