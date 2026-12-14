"use client";

/**
 * Admin Dashboard shell — branded dark sidebar + clean white top bar.
 * Responsive: sidebar collapses into a slide-over below `lg`.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import AdminNotificationsBell from "./AdminNotificationsBell";
import {
  Calendar,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { NAV } from "../../lib/admin/sections";
import { SLUG_PERMISSION } from "../../lib/admin/permissions";
import LocationButton from "../LocationButton";
import { useApp } from "../AppProvider";
import { registerWebPush } from "../../lib/web-push";
import { icon } from "./registry";

function SidebarBody({ activeSlug, onNavigate, nav }: { activeSlug: string; onNavigate?: () => void; nav: typeof NAV }) {
  return (
    <nav className="no-scrollbar flex-1 overflow-y-auto px-3 py-4">
      {nav.map((group, gi) => (
        <div key={group.section ?? `g${gi}`} className="mb-2">
          {group.section && (
            <p className="px-3 pb-1.5 pt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400/60">
              {group.section}
            </p>
          )}
          {group.items.map((item) => {
            const href = item.slug ? `/admin/${item.slug}` : "/admin";
            const active = activeSlug === item.slug;
            const Icon = icon(item.icon);
            return (
              <Link
                key={item.slug || "dashboard"}
                href={href}
                onClick={onNavigate}
                className={`mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-all duration-200 ${
                  active
                    ? "bg-gradient-to-r from-flame to-orange-500 text-white shadow-[0_10px_24px_-10px_rgba(242,138,27,0.75)] ring-1 ring-white/15"
                    : item.slug === "booking-test"
                      ? "bg-orange-500/15 text-orange-300 ring-1 ring-orange-400/40 hover:bg-orange-500/25 hover:text-orange-200"
                      : "text-slate-300/85 hover:translate-x-0.5 hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function Sidebar({ activeSlug, nav, siteName }: { activeSlug: string; nav: typeof NAV; siteName: string }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/10 bg-[#062F58] text-slate-300 shadow-[12px_0_40px_-28px_rgba(6,47,88,0.65)] lg:flex">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kaamdaar-icon.png" alt={siteName} className="h-9 w-9 rounded-lg ring-1 ring-white/20" />
        <div className="leading-tight">
          <span className="block text-[15px] font-extrabold text-white">{siteName}</span>
          <span className="block text-[10px] font-semibold text-slate-400">Admin Console</span>
        </div>
      </div>
      <SidebarBody activeSlug={activeSlug} nav={nav} />
      <div className="border-t border-white/10 px-4 py-3">
        <p className="text-[10px] font-semibold text-slate-500">Kaamdaar · v2</p>
      </div>
    </aside>
  );
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [perms, setPerms] = useState<string[] | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { settings } = useApp();
  useEffect(() => { void registerWebPush("/api/admin/device-token"); }, []);
  useEffect(() => {
    fetch("/api/admin/me").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d) setPerms(Array.isArray(d.permissions) ? d.permissions : []);
    }).catch(() => setPerms([]));
  }, []);
  const visibleNav = useMemo(() => {
    if (perms === null) return NAV;
    return NAV.map((g) => ({
      ...g,
      items: g.items.filter((item) => {
        const p = SLUG_PERMISSION[item.slug];
        if (!p) return true;
        return perms.includes("*") || perms.includes(p);
      }),
    })).filter((g) => g.items.length > 0);
  }, [perms]);
  const siteName = settings.site_name?.trim() || "Kaamdaar";

  const activeSlug = useMemo(() => {
    if (!pathname || pathname === "/admin") return "";
    const seg = pathname.split("/").filter(Boolean).pop() ?? "";
    return seg === "admin" ? "" : seg;
  }, [pathname]);

  const title = useMemo(() => {
    for (const g of visibleNav) for (const it of g.items) if (it.slug === activeSlug) return it.label;
    return "Dashboard";
  }, [activeSlug, visibleNav]);

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.replace("/admin/login");
  }

  return (
    <div className="min-h-screen bg-offwhite text-navy">
      <Sidebar activeSlug={activeSlug} nav={visibleNav} siteName={siteName} />

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="no-scrollbar absolute inset-y-0 left-0 flex w-72 flex-col bg-[#062F58] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/kaamdaar-icon.png" alt={siteName} className="h-8 w-8 rounded-lg" />
                <span className="text-sm font-bold text-white">{siteName} Admin</span>
              </div>
              <button type="button" onClick={() => setMobileOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            <SidebarBody activeSlug={activeSlug} onNavigate={() => setMobileOpen(false)} nav={visibleNav} />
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

          <Link href="/admin" className="flex shrink-0 items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/kaamdaar-icon.png" alt={siteName} className="h-9 w-9 rounded-lg" />
            <span className="hidden leading-tight sm:block">
              <span className="block text-[15px] font-extrabold text-blue-600">{siteName}</span>
              <span className="block text-[10px] font-semibold text-slate-400">— Har Kaam Turant —</span>
            </span>
          </Link>

          <label className="mx-auto hidden max-w-xl flex-1 items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-2.5 transition focus-within:border-blue-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-50 md:flex">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="search"
              autoComplete="off"
              aria-label="Search admin"
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
              placeholder="Search bookings, customers, providers, services..."
            />
          </label>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <LocationButton variant="inline" className="flex max-w-[13rem]" />
            <button
              type="button"
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 lg:flex"
            >
              <Calendar className="h-3.5 w-3.5 text-blue-600" /> 01 Oct 2026 – 31 Oct 2026
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>
            <AdminNotificationsBell />

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-xl px-1.5 py-1.5 transition hover:bg-slate-100"
              >
                <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-blue-600 to-blue-800 text-xs font-bold text-white shadow-sm">
                  AK
                </span>
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block text-[13px] font-bold text-navy">Admin</span>
                  <span className="block text-[10px] text-slate-400">Super Admin</span>
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    <Link
                      href="/super-admin"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                      onClick={() => setMenuOpen(false)}
                    >
                      <ShieldCheck className="h-4 w-4" /> Super Admin Centre
                    </Link>
                    <Link
                      href="/"
                      className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
                      onClick={() => setMenuOpen(false)}
                    >
                      <Search className="h-4 w-4" /> Customer website
                    </Link>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" /> Log out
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
