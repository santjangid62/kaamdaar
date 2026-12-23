"use client";

import Link from "next/link";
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
        className="inline-flex items-center gap-1.5 rounded-xl border border-navy-soft bg-navy-700 px-3 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-navy-soft"
        title={s.nav.language}
        aria-expanded={open}
      >
        <Languages className="h-4 w-4 text-amber" />
        {lang === "en" ? "EN / HI" : "HI / EN"}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-50 w-36 overflow-hidden rounded-xl border border-[#C9D9EC] bg-white shadow-xl">
          {(["en", "hi"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => {
                setLang(l);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between px-3.5 py-2.5 text-sm transition hover:bg-sky ${
                lang === l ? "font-semibold text-primary" : "text-[#071B30]"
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
  const { lang, s } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);

  const links = [
    { href: "/", label: lang === "hi" ? "होम" : "Home" },
    { href: "/services", label: s.nav.services },
    { href: "/how-it-works", label: s.nav.howItWorks },
    { href: "/#areas", label: lang === "hi" ? "हमारे क्षेत्र" : "Areas we Serve" },
    { href: "/help", label: lang === "hi" ? "सहायता और सपोर्ट" : "Help & Support" },
  ];
  const siteName = settings.site_name?.trim() || "Kaamdaar";
  const tagline = "HAR KAAM TURANT";

  return (
    <header className="sticky top-0 z-50 border-b border-navy-700 bg-navy text-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="group flex shrink-0 items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-flame text-lg font-bold text-[#071B30] transition group-hover:bg-amber">
            K
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[17px] font-bold tracking-tight text-white">{siteName.toUpperCase()}</span>
            <span className="mt-1 text-[10px] font-semibold tracking-[0.12em] text-amber">{tagline}</span>
          </span>
        </Link>

        {/* Desktop navigation — always visible on larger screens. */}
        <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
          {links.map((l) => {
            const active = l.href !== "/#areas" && (l.href === "/" ? pathname === "/" : pathname.startsWith(l.href));
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`text-sm font-medium transition-colors hover:text-amber ${
                  active ? "text-amber" : "text-white"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        {/* Desktop controls — visible on larger screens. */}
        <div className="hidden items-center gap-2.5 md:flex">
          <button
            type="button"
            onClick={() => openVoiceAssistant(true)}
            className="grid h-10 w-10 place-items-center rounded-xl border border-navy-soft bg-navy-700 text-amber transition hover:bg-navy-soft"
            title={s.nav.voice}
            aria-label={s.nav.voice}
          >
            <Mic className="h-4 w-4" />
          </button>
          <LanguageSwitcher />
          {ready && user ? (
            <>
              <Link
                href="/dashboard"
                className="flex items-center gap-2 rounded-xl border border-navy-soft bg-navy-700 px-2 py-1.5 text-sm font-semibold text-white transition hover:bg-navy-soft"
                title={s.nav.myProfile}
              >
                {ready && user?.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.photo} alt="My profile" className="h-7 w-7 rounded-full object-cover ring-2 ring-amber" />
                ) : (
                  <UserIcon className="h-4 w-4 text-amber" />
                )}
              </Link>
              <button
                type="button"
                onClick={() => {
                  logout();
                  router.push("/");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-white/85 transition hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" /> {s.nav.logout}
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-flame px-5 py-2.5 text-sm font-semibold text-[#071B30] transition hover:bg-amber-hover"
            >
              <LogIn className="h-4 w-4" />
              {lang === "hi" ? "लॉगिन / साइन अप" : "Login / Sign Up"}
            </Link>
          )}
        </div>

        {/* Mobile hamburger. */}
        <button
          type="button"
          className="rounded-xl border border-navy-soft bg-navy-700 p-2 text-white transition hover:bg-navy-soft md:hidden"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Menu"
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-navy-700 bg-navy px-4 py-4 md:hidden">
          <div className="mx-auto flex max-w-7xl flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <LocationButton variant="inline" />
              <button
                type="button"
                onClick={() => {
                  openVoiceAssistant(true);
                  setMenuOpen(false);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-navy-soft bg-navy-700 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-navy-soft"
              >
                <Mic className="h-4 w-4 text-amber" /> {s.nav.voice}
              </button>
              <LanguageSwitcher />
            </div>

            <nav className="flex flex-col gap-1">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-medium text-white transition hover:bg-navy-700 hover:text-amber"
                >
                  {l.label}
                </Link>
              ))}
            </nav>

            {ready && user ? (
              <div className="flex flex-col gap-1 border-t border-navy-700 pt-3">
                <Link
                  href="/dashboard"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-700"
                >
                  {ready && user?.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={user.photo} alt="My profile" className="h-8 w-8 rounded-full object-cover ring-2 ring-amber" />
                  ) : (
                    <UserIcon className="h-4 w-4 text-amber" />
                  )}
                  {s.nav.myProfile}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    setMenuOpen(false);
                    router.push("/");
                  }}
                  className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-white/85 transition hover:bg-white/10"
                >
                  <LogOut className="h-4 w-4" /> {s.nav.logout}
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-flame px-4 py-2.5 text-center text-sm font-semibold text-[#071B30] transition hover:bg-amber-hover"
              >
                <LogIn className="h-4 w-4" />
                {lang === "hi" ? "लॉगिन / साइन अप" : "Login / Sign Up"}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
