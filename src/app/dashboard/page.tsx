"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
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

export default function DashboardPage() {
  const router = useRouter();
  const { user, ready, location, refreshUser } = useApp();
  const { s } = useLang();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [suspendBusy, setSuspendBusy] = useState(false);
  const [suspendMessage, setSuspendMessage] = useState("");
  const [suspendError, setSuspendError] = useState("");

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

  async function requestUnsuspend() {
    if (!user) return;
    setSuspendBusy(true);
    setSuspendError("");
    setSuspendMessage("");
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(user.id)}/unsuspend-request`, {
        method: "POST",
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; emailStatus?: string };
      if (!res.ok) throw new Error(data.error || "Could not send your request");
      setSuspendMessage(data.emailStatus || "Your request has been sent to Admin.");
      await refreshUser();
    } catch (e) {
      setSuspendError(e instanceof Error ? e.message : "Could not send your request");
    } finally {
      setSuspendBusy(false);
    }
  }

  const suspendedUntilTs = Number(user.suspendedUntil ?? 0);
  const suspendedUntilText = suspendedUntilTs
    ? new Date(suspendedUntilTs).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
    : "15 days";
  const requestedTs = Number(user.unsuspendRequest?.requestedAt ?? 0);
  const requestedText = requestedTs
    ? new Date(requestedTs).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
    : "";

  const active = bookings.filter(
    (b) => b.status === "accepted" || b.status === "in_progress",
  ).length;
  const upcoming = bookings.filter((b) => b.status === "scheduled").length;
  const done = bookings.filter(
    (b) => b.status === "completed" || b.status === "cancelled",
  ).length;

  const stats = [
    { value: active, label: s.dashboard.active, icon: Clock, tone: "from-blue-500 to-blue-700", bg: "bg-blue-50 text-blue-700" },
    { value: upcoming, label: s.dashboard.upcoming, icon: CalendarCheck, tone: "from-amber-500 to-orange-600", bg: "bg-amber-50 text-amber-700" },
    { value: done, label: s.dashboard.completed, icon: ArrowRight, tone: "from-emerald-500 to-green-700", bg: "bg-green-50 text-green-700" },
  ];

  const displayName = user.firstName || user.phone.slice(-4);

  return (
    <div className="bg-offwhite">
      <div className="section-shell py-6 sm:py-8">
        {user.status === "suspended" && (
          <section
            role="alert"
            className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-5 sm:p-6"
          >
            <h2 className="text-lg font-extrabold text-red-900">Account temporarily suspended</h2>
            <p className="mt-1 text-sm leading-6 text-red-800">
              Your account is suspended until {suspendedUntilText} because you cancelled more than 3 bookings. You cannot book new services until your account is active again.
            </p>
            {user.unsuspendRequest?.status === "pending" ? (
              <p className="mt-3 text-sm font-semibold text-emerald-800">
                Request sent to Admin{requestedText ? ` on ${requestedText}` : ""}. Admin will verify and unsuspend your account.
              </p>
            ) : (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => void requestUnsuspend()}
                  disabled={suspendBusy}
                  className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
                >
                  {suspendBusy ? "Sending request…" : "Unsuspend my account"}
                </button>
                <p className="mt-2 text-xs leading-5 text-red-700">
                  This sends a reactivation request to Admin. You can book again as soon as Admin verifies and unsuspends your account.
                </p>
              </div>
            )}
            {suspendMessage && <p className="mt-2 text-sm font-semibold text-emerald-800">{suspendMessage}</p>}
            {suspendError && <p className="mt-2 text-sm font-semibold text-red-700">{suspendError}</p>}
          </section>
        )}

        {/* welcome banner */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy via-blue-800 to-blue-900 px-5 py-7 text-white shadow-[0_20px_50px_-24px_rgba(6,47,88,0.55)] sm:px-8 sm:py-9">
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-flame/25 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-blue-400/20 blur-3xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-200">
                {s.dashboard.welcome}
              </p>
              <h1 className="mt-1 truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl lg:text-4xl">
                {displayName}
              </h1>
              <p className="mt-2 flex items-center gap-1.5 text-sm text-blue-100">
                <MapPin className="h-4 w-4 text-flame" />
                {location?.label ?? s.dashboard.setLoc}
              </p>
            </div>
            <Link href="/services" className="btn-accent shadow-lg shadow-orange-950/20">
              {s.dashboard.bookCta} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          {/* main column */}
          <div className="min-w-0 space-y-5">
            {/* stats */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.label} className="card group flex items-center gap-4 p-5 transition hover:-translate-y-0.5">
                    <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${stat.tone} text-white shadow-md`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-2xl font-extrabold leading-none text-navy">{stat.value}</p>
                      <p className="mt-1 truncate text-sm text-slate-500">{stat.label}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* quick actions */}
            <section className="card p-5 sm:p-6">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                {s.dashboard.actions}
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {s.dashboard.quick.map((label, i) => {
                  const Icon = QUICK_ICONS[i];
                  return (
                    <Link
                      key={label}
                      href={QUICK_HREFS[i]}
                      className="group flex flex-col items-start gap-3 rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/60 px-4 py-4 text-sm font-semibold text-slate-700 transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
                    >
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-700 transition group-hover:bg-blue-600 group-hover:text-white">
                        <Icon className="h-5 w-5" />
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
            <section className="card overflow-hidden p-0">
              <div className="bg-gradient-to-br from-blue-50 to-white p-5">
                <div className="flex items-center gap-3">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-flame to-orange-600 text-base font-extrabold text-white shadow-md">
                    {displayName.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-navy">{displayName}</p>
                    <p className="truncate text-xs text-slate-500">+91 {user.phone.replace(/^\+?91/, "")}</p>
                  </div>
                </div>
              </div>
              <div className="border-t border-slate-100 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {s.dashboard.yourProfile}
                </p>
                <Link
                  href="/profile"
                  className="mt-2 flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                >
                  {s.dashboard.viewProfile}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-5 shadow-[var(--shadow-card)]">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-blue-700 shadow-sm">
                <LifeBuoy className="h-5 w-5" />
              </span>
              <h2 className="mt-3 font-bold text-navy">{s.dashboard.helpTitle}</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">{s.dashboard.helpText}</p>
              <Link
                href="/help"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:underline"
              >
                {s.dashboard.support}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
