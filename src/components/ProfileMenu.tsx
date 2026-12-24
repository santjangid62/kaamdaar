"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpenText,
  FileText,
  Gift,
  Info,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  ShieldCheck,
  Star,
  Trash2,
  UserRound,
} from "lucide-react";
import { useApp } from "./AppProvider";
import { useLang } from "../lib/i18n";

type SectionKey = "overview" | "profile" | "bookings" | "addresses" | "reviews";

/** Indices refer to s.profile.menu so both languages stay aligned. */
const MAIN_ITEMS: Array<{ target: SectionKey; key?: number; icon: typeof UserRound; label?: { en: string; hi: string } }> = [
  { target: "overview", icon: LayoutDashboard, label: { en: "Overview", hi: "डैशबोर्ड" } },
  { target: "bookings", key: 1, icon: BookOpenText },
  { target: "addresses", key: 2, icon: MapPin },
  { target: "profile", key: 0, icon: UserRound },
  { target: "reviews", key: 9, icon: Star },
];

const MORE_LINKS = [
  { href: "/help", key: 3, icon: LifeBuoy },
  { href: "/refer", key: 4, icon: Gift },
];

const INFO_LINKS = [
  { href: "/terms", key: 5, icon: FileText },
  { href: "/about", key: 6, icon: Info },
  { href: "/privacy", key: 7, icon: ShieldCheck },
  { href: "/delete-account", key: 8, icon: Trash2 },
];

export default function ProfileMenu({
  activeSection,
  onSelect,
}: {
  activeSection: string;
  onSelect: (s: SectionKey) => void;
}) {
  const router = useRouter();
  const { user, logout, ready } = useApp();
  const { lang, s } = useLang();

  if (!ready || !user) return null;

  return (
    <nav aria-label="Dashboard navigation" className="space-y-4">
      <div>
        <p className="px-3 pb-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400">
          {lang === "hi" ? "मुख्य मेन्यू" : "Main menu"}
        </p>
        <ul className="space-y-0.5">
          {MAIN_ITEMS.map((item) => {
            const Icon = item.icon;
            const label = item.label ? item.label[lang === "hi" ? "hi" : "en"] : s.profile.menu[item.key ?? 0];
            const active = activeSection === item.target;
            return (
              <li key={item.target}>
                <button
                  type="button"
                  onClick={() => onSelect(item.target)}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-normal transition ${
                    active
                      ? "bg-orange-50 text-orange-700 shadow-[inset_0_0_0_1px_rgba(251,146,60,0.25)]"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? "text-orange-600" : "text-slate-400"}`} />
                  <span className="truncate">{label}</span>
                  {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-orange-500" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <p className="px-3 pb-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400">
          {lang === "hi" ? "अन्य" : "More"}
        </p>
        <ul className="space-y-0.5">
          {MORE_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-normal text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                  {s.profile.menu[item.key]}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="border-t border-slate-100 pt-3">
        <ul className="space-y-0.5">
          {INFO_LINKS.map((item) => {
            const Icon = item.icon;
            const danger = item.key === 8;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-normal transition ${
                    danger ? "text-red-600 hover:bg-red-50" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${danger ? "text-red-500" : "text-slate-400"}`} />
                  {s.profile.menu[item.key]}
                </Link>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={() => {
            logout();
            router.push("/");
          }}
          className="mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-normal text-red-600 transition hover:bg-red-50"
        >
          <LogOut className="h-4 w-4" /> {s.profile.menu[10]}
        </button>
      </div>
    </nav>
  );
}
