"use client";

/**
 * Shared console shell for the Admin and Super Admin panels.
 * Branded dark sidebar + white top bar, responsive slide-over below `lg`.
 * Both panels render the exact same layout; only the nav, console label and
 * logout endpoint differ.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import AdminNotificationsBell from "./AdminNotificationsBell";
import LocationButton from "../LocationButton";
import { useApp } from "../AppProvider";
import { useLang } from "../../lib/i18n";
import { trAdmin } from "../../lib/admin-i18n";
import { useDomTranslate } from "../../lib/dom-translate";
import { registerWebPush } from "../../lib/web-push";
import { icon } from "./registry";

export interface ShellNavItem {
  href: string;
  label: string;
  icon: string;
  permission?: string;
  highlight?: boolean;
}

export interface ShellNavGroup {
  section?: string;
  items: ShellNavItem[];
}

interface PanelShellProps {
  variant: "admin" | "super";
  nav: ShellNavGroup[];
  homeHref: string;
  logoutUrl: string;
  children: React.ReactNode;
}

interface Identity {
  name: string;
  email: string;
  role: string;
  permissions: string[];
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "AD";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export default function PanelShell({ variant, nav, homeHref, logoutUrl, children }: PanelShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [today, setToday] = useState("");
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [perms, setPerms] = useState<string[] | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { settings } = useApp();
  const { lang, setLang } = useLang();
  const t = (text: string) => trAdmin(text, lang);
  useDomTranslate(lang, trAdmin);

  const isSuper = variant === "super";
  const consoleName = t(isSuper ? "Super Admin Console" : "Admin Console");
  const baseLabel = t(isSuper ? "Super Admin" : "Admin");

  useEffect(() => {
    if (!isSuper) void registerWebPush("/api/admin/device-token");
  }, [isSuper]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setToday(new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: (Partial<Identity> & { authed?: boolean }) | null) => {
        if (!alive) return;
        if (d && d.authed) {
          setPerms(Array.isArray(d.permissions) ? d.permissions : []);
          setIdentity({
            name: isSuper ? (d.name || "Super Admin") : (d.name || "Admin"),
            email: d.email ?? "",
            role: isSuper ? "Super Admin" : (d.role || "Admin"),
            permissions: Array.isArray(d.permissions) ? d.permissions : [],
          });
        } else {
          setPerms([]);
          setIdentity({ name: baseLabel, email: "", role: baseLabel, permissions: [] });
        }
      })
      .catch(() => {
        if (alive) setPerms(isSuper ? ["*"] : []);
      });
    return () => {
      alive = false;
    };
  }, [baseLabel, isSuper]);

  const visibleNav = useMemo<ShellNavGroup[]>(() => {
    if (isSuper || perms === null) return nav;
    return nav
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => {
          if (!item.permission) return true;
          return perms.includes("*") || perms.includes(item.permission);
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [isSuper, nav, perms]);

  const flatNav = useMemo(() => visibleNav.flatMap((g) => g.items), [visibleNav]);

  const isActive = (href: string) => {
    if (!pathname) return false;
    if (href === homeHref || href === "/admin") return pathname === href;
    return pathname === href || pathname.startsWith(href + "/");
  };

  const activeItem = flatNav.find((it) => isActive(it.href));
  const title = t(activeItem?.label ?? "Dashboard");

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return flatNav.filter((it) => it.label.toLowerCase().includes(q) || it.href.toLowerCase().includes(q)).slice(0, 8);
  }, [flatNav, query]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const siteName = settings.site_name?.trim() || "Kaamdaar";
  const userName = identity?.name || baseLabel;
  const userRole = identity?.role || baseLabel;

  async function logout() {
    await fetch(logoutUrl, { method: "POST" });
    router.replace(isSuper ? "/super-admin/login" : "/admin/login");
  }

  function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
    return (
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 py-3">
        {visibleNav.map((group, gi) => (
          <div key={group.section ?? `g${gi}`} className="mb-1.5">
            {group.section && (
              <p className="px-3 pb-1.5 pt-3 text-[10px] font-normal uppercase tracking-[0.16em] text-slate-400/70">
                {t(group.section)}
              </p>
            )}
            {group.items.map((item) => {
              const active = isActive(item.href);
              const Icon = icon(item.icon);
              return (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-normal transition-all duration-200 ${
                    active
                      ? "bg-gradient-to-r from-flame to-orange-500 text-white shadow-[0_10px_24px_-10px_rgba(242,138,27,0.75)] ring-1 ring-white/15"
                      : item.highlight
                        ? "bg-orange-500/15 text-orange-300 ring-1 ring-orange-400/40 hover:bg-orange-500/25 hover:text-orange-200"
                        : "text-slate-300/85 hover:translate-x-0.5 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{t(item.label)}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    );
  }

  return (
    <div className="min-h-screen bg-offwhite text-navy">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/10 bg-navy text-slate-300 shadow-[12px_0_40px_-28px_rgba(0,28,60,0.65)] lg:flex">
        <Link href={homeHref} className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/kaamdaar-icon.png" alt={siteName} className="h-9 w-9 rounded-lg ring-1 ring-white/20" />
          <div className="leading-tight">
            <span className="block text-[15px] font-normal text-white">{siteName}</span>
            <span className={`block text-[10px] font-normal ${isSuper ? "text-amber" : "text-slate-400"}`}>
              {consoleName}
            </span>
          </div>
        </Link>
        <SidebarBody />
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-2.5 rounded-xl bg-white/5 p-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-600 to-blue-800 text-[11px] font-normal text-white">
              {initials(userName)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[12px] font-normal text-white">{userName}</span>
              <span className="block truncate text-[10px] text-slate-400">{userRole}</span>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              title="Log out"
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 px-1 text-[10px] font-normal text-slate-500">
            {siteName} · {isSuper ? "Full platform control" : "v2"}
          </p>
        </div>
      </aside>

      {/* mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="no-scrollbar absolute inset-y-0 left-0 flex w-72 flex-col bg-navy shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/kaamdaar-icon.png" alt={siteName} className="h-8 w-8 rounded-lg" />
                <span className="text-sm font-normal text-white">{isSuper ? "Super Admin" : `${siteName} Admin`}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <SidebarBody onNavigate={() => setMobileOpen(false)} />
            <div className="border-t border-white/10 p-3">
              <button
                type="button"
                onClick={() => void logout()}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-normal text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" /> {t("Log out")}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-[4.5rem] items-center gap-3 border-b border-slate-200/80 bg-white/90 px-4 shadow-[0_6px_24px_-20px_rgba(15,23,42,0.45)] backdrop-blur-xl sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0 shrink-0">
            <p className="flex items-center gap-1.5 text-[10px] font-normal uppercase tracking-[0.14em] text-slate-400">
              {isSuper ? <ShieldCheck className="h-3 w-3 text-orange-500" /> : null}
              {baseLabel}
            </p>
            <p className="truncate text-sm font-normal text-navy">{title}</p>
          </div>

          {/* quick search across sections */}
          <div ref={searchRef} className="relative mx-auto hidden w-full max-w-md flex-1 md:block">
            <label className="flex items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-2.5 transition focus-within:border-blue-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-50">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                type="search"
                autoComplete="off"
                aria-label={t("Search console sections")}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                placeholder={t("Jump to bookings, customers, payments…")}
              />
            </label>
            {searchOpen && query.trim() !== "" && (
              <div className="absolute left-0 right-0 z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                {matches.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-slate-400">No section matches “{query}”.</p>
                ) : (
                  matches.map((it) => {
                    const Icon = icon(it.icon);
                    return (
                      <Link
                        key={it.href + it.label}
                        href={it.href}
                        onClick={() => {
                          setQuery("");
                          setSearchOpen(false);
                        }}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-600 transition hover:bg-blue-50 hover:text-blue-700"
                      >
                        <Icon className="h-4 w-4 text-slate-400" />
                        {t(it.label)}
                        <span className="ml-auto text-[10px] text-slate-400">{it.href}</span>
                      </Link>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setLang(lang === "hi" ? "en" : "hi")}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-normal text-slate-600 transition hover:bg-slate-100"
              title={t("Change language")}
            >
              {lang === "hi" ? "English" : "हिंदी"}
            </button>
            <LocationButton variant="inline" className="hidden max-w-[12rem] xl:flex" />
            {today && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-normal text-slate-500 lg:flex">
                {today}
              </span>
            )}
            <AdminNotificationsBell />

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-xl px-1.5 py-1.5 transition hover:bg-slate-100"
                aria-expanded={menuOpen}
                aria-label="Account menu"
              >
                <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-blue-600 to-blue-800 text-xs font-normal text-white shadow-sm">
                  {initials(userName)}
                </span>
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block max-w-[9rem] truncate text-[13px] font-normal text-navy">{userName}</span>
                  <span className="block text-[10px] text-slate-400">{userRole}</span>
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    <div className="border-b border-slate-100 px-4 py-2.5">
                      <p className="truncate text-xs font-normal text-navy">{userName}</p>
                      <p className="truncate text-[11px] text-slate-400">{identity?.email || userRole}</p>
                    </div>
                    {isSuper ? (
                      <Link
                        href="/admin"
                        className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
                        onClick={() => setMenuOpen(false)}
                      >
                        <ShieldCheck className="h-4 w-4 text-blue-600" /> {t("Open Admin Console")}
                      </Link>
                    ) : (
                      <Link
                        href="/super-admin"
                        className="flex items-center gap-2 px-4 py-2.5 text-sm font-normal text-blue-700 hover:bg-blue-50"
                        onClick={() => setMenuOpen(false)}
                      >
                        <ShieldCheck className="h-4 w-4" /> {t("Super Admin Centre")}
                      </Link>
                    )}
                    <Link
                      href="/"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
                      onClick={() => setMenuOpen(false)}
                    >
                      <ExternalLink className="h-4 w-4" /> {t("Customer website")}
                    </Link>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" /> {t("Log out")}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="px-4 py-7 sm:px-6 lg:px-8 lg:py-8" data-page={title}>
          {children}
        </main>
      </div>
    </div>
  );
}
