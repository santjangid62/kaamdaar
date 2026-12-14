"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  ChevronRight,
  Clock,
  Gift,
  LifeBuoy,
  MapPin,
  UserRound,
} from "lucide-react";
import { useApp } from "../../components/AppProvider";
import { useLang } from "../../lib/i18n";
import MyBookings from "../../components/MyBookings";
import { listBookings } from "../../lib/store";
import type { Booking } from "../../lib/types";

const QUICK_HREFS = ["/profile", "/services", "/refer", "/help"];
const QUICK_ICONS = [UserRound, CalendarCheck, Gift, LifeBuoy];

/**
 * Signed-in landing page: returning users come here after OTP verification
 * (new users go to /profile to complete their details instead).
 */
export default function DashboardPage() {
  const router = useRouter();
  const { user, ready, location } = useApp();
  const { s } = useLang();
  const [bookings, setBookings] = useState<Booking[]>([]);

  // A visitor who deep-links here while signed out goes to login; a visitor
  // who was signed in and then logged out goes home (never bounced back to
  // the login screen they just left).
  const hadUser = useRef(false);

  useEffect(() => {
    if (user) {
      hadUser.current = true;
      return;
    }
    if (ready) router.replace(hadUser.current ? "/" : "/login?next=/dashboard");
  }, [ready, user, router]);

  useEffect(() => {
    if (user) void listBookings(user.id).then(setBookings);
  }, [user]);

  if (!ready || !user) return null;

  const active = bookings.filter(
    (b) => b.status === "accepted" || b.status === "in_progress",
  ).length;
  const upcoming = bookings.filter((b) => b.status === "scheduled").length;
  const done = bookings.filter(
    (b) => b.status === "completed" || b.status === "cancelled",
  ).length;

  const stats = [
    { value: active, label: s.dashboard.active, icon: Clock, tone: "bg-blue-50 text-blue-700" },
    { value: upcoming, label: s.dashboard.upcoming, icon: CalendarCheck, tone: "bg-amber-50 text-amber-700" },
    { value: done, label: s.dashboard.completed, icon: ArrowRight, tone: "bg-green-50 text-green-700" },
  ];

  const displayName = user.firstName || user.phone.slice(-4);

  return (
    <div className="bg-offwhite">
      <div className="section-shell py-6 sm:py-8">
        {/* welcome banner */}
        <section className="relative overflow-hidden rounded-3xl bg-navy px-5 py-6 text-white shadow-[var(--shadow-card)] sm:px-7 sm:py-8">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-flame/20 blur-2xl"
          />
          <div className="relative flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-200">
                {s.dashboard.welcome}
              </p>
              <h1 className="mt-1 truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {displayName}
              </h1>
              <p className="mt-2 flex items-center gap-1.5 text-sm text-blue-100">
                <MapPin className="h-4 w-4 text-flame" />
                {location?.label ?? s.dashboard.setLoc}
              </p>
            </div>
            <Link href="/services" className="btn-accent">
              {s.dashboard.bookCta} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
          {/* main column */}
          <div className="min-w-0 space-y-5">
            {/* stats */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.label} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${stat.tone}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xl font-extrabold leading-none text-slate-900 sm:text-2xl">{stat.value}</p>
                      <p className="mt-1 truncate text-xs text-slate-500 sm:text-sm">{stat.label}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* quick actions */}
            <section className="card p-4 sm:p-5">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                {s.dashboard.actions}
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {s.dashboard.quick.map((label, i) => {
                  const Icon = QUICK_ICONS[i];
                  return (
                    <Link
                      key={label}
                      href={QUICK_HREFS[i]}
                      className="group flex flex-col items-start gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
                    >
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-700 group-hover:bg-white">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="leading-5">{label}</span>
                    </Link>
                  );
                })}
              </div>
            </section>

            {/* bookings */}
            <MyBookings />
          </div>

          {/* side column */}
          <aside className="space-y-4">
            <section className="card p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-flame/15 text-base font-extrabold text-flame-700">
                  {displayName.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900">{displayName}</p>
                  <p className="truncate text-xs text-slate-500">+91 {user.phone.replace(/^\+?91/, "")}</p>
                </div>
              </div>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {s.dashboard.yourProfile}
              </p>
              <Link
                href="/profile"
                className="mt-2 flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
              >
                {s.dashboard.viewProfile}
                <ChevronRight className="h-4 w-4" />
              </Link>
            </section>

            <section className="rounded-2xl border border-blue-100 bg-blue-50 p-5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-blue-700">
                <LifeBuoy className="h-5 w-5" />
              </span>
              <h2 className="mt-3 font-bold text-navy">{s.dashboard.helpTitle}</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">{s.dashboard.helpText}</p>
              <Link
                href="/help"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:underline"
              >
                {s.dashboard.support}
                <ChevronRight className="h-4 w-4" />
              </Link>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
