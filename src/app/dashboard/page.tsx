"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpenText,
  CalendarDays,
  Copy,
  Gift,
  Share2,
  CheckCircle2,
  Clock,
  HelpCircle,
  IndianRupee,
  Loader2,
  MapPin,
  Phone,
  Plus,
  Send,
  Star,
  UserRound,
} from "lucide-react";
import { useApp } from "../../components/AppProvider";
import ProfileDetails from "../../components/ProfileDetails";
import AddressBook from "../../components/AddressBook";
import MyBookings from "../../components/MyBookings";
import ProfileMenu from "../../components/ProfileMenu";
import BookingReviewPanel from "../../components/BookingReviewPanel";
import { listAddresses, listBookings, listMyReviews } from "../../lib/store";
import type { Booking } from "../../lib/types";
import type { BookingReview } from "../../lib/store";

type Section = "overview" | "profile" | "bookings" | "addresses" | "reviews";

const SECTIONS: Section[] = ["overview", "profile", "bookings", "addresses", "reviews"];

const STATUS_LABEL: Record<Booking["status"], string> = {
  dispatched: "Finding Pro",
  accepted: "Pro Assigned",
  scheduled: "Scheduled",
  enroute: "On the way",
  arrived: "Arrived",
  in_progress: "In Progress",
  pending_confirm: "Completing",
  completed: "Completed",
  cancelled: "Cancelled",
};

const STATUS_TONE: Record<Booking["status"], string> = {
  dispatched: "bg-amber-50 text-amber-700",
  accepted: "bg-blue-50 text-blue-700",
  scheduled: "bg-amber-50 text-amber-700",
  enroute: "bg-indigo-50 text-indigo-700",
  arrived: "bg-indigo-50 text-indigo-700",
  in_progress: "bg-indigo-50 text-indigo-700",
  pending_confirm: "bg-purple-50 text-purple-700",
  completed: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-red-50 text-red-600",
};

function DashboardContent() {
  const params = useSearchParams();
  const { user, ready, location } = useApp();
  const setup = params.get("setup") === "1";
  const profileComplete = !!user?.firstName?.trim();
  const booked = params.get("booked") === "1";
  const sectionParam = params.get("section") as Section | null;
  const [activeSection, setActiveSection] = useState<Section>(() => {
    if (sectionParam && SECTIONS.includes(sectionParam)) return sectionParam;
    if (booked) return "bookings";
    if (setup) return "profile";
    return "overview";
  });
  const rawTab = params.get("tab");
  const tab = rawTab && ["current", "upcoming", "previous"].includes(rawTab) ? (rawTab as "current" | "upcoming" | "previous") : undefined;

  const [areaState, setAreaState] = useState("");
  const [addressCount, setAddressCount] = useState(0);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [reviews, setReviews] = useState<BookingReview[]>([]);
  const [suggestion, setSuggestion] = useState("");
  const [suggestionBusy, setSuggestionBusy] = useState(false);
  const [suggestionStatus, setSuggestionStatus] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (booked) document.getElementById("bookings")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [booked]);

  useEffect(() => {
    if (!user || profileComplete) return;
    if (activeSection === "bookings") setActiveSection("profile");
  }, [user, profileComplete, activeSection]);

  useEffect(() => {
    if (!user) return;
    void listAddresses(user.id)
      .then((rows) => {
        setAddressCount(rows.length);
        if (location?.area || location?.city) return;
        const first = rows.find((r) => r.isDefault) ?? rows[0];
        if (first) setAreaState(first.area || first.city || "");
      })
      .catch(() => undefined);
  }, [user, location]);

  useEffect(() => {
    if (!user) return;
    void listBookings(user.id).then(setBookings).catch(() => undefined);
  }, [user, activeSection]);

  const refreshReviews = () => {
    if (!user) return;
    void listMyReviews().then((rows) => setReviews(rows)).catch(() => undefined);
  };

  useEffect(() => {
    if (!user) return;
    let active = true;
    void listMyReviews().then((rows) => { if (active) setReviews(rows); }).catch(() => undefined);
    return () => { active = false; };
  }, [user, activeSection]);

  const stats = useMemo(() => {
    const active = bookings.filter((b) => !["completed", "cancelled"].includes(b.status));
    const completed = bookings.filter((b) => b.status === "completed");
    const upcoming = bookings.filter(
      (b) => b.mode === "scheduled" && b.status !== "cancelled" && b.status !== "completed",
    );
    return { active: active.length, completed: completed.length, upcoming: upcoming.length };
  }, [bookings]);

  const recentBookings = useMemo(
    () =>
      [...bookings]
        .filter((b) => b.status !== "cancelled")
        .sort((a, b) => Number(b.createdAt ?? 0) - Number(a.createdAt ?? 0))
        .slice(0, 3),
    [bookings],
  );

  if (!ready) return <div className="flex justify-center py-24 text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-blue-50"><UserRound className="h-7 w-7 text-blue-600" /></span>
        <h1 className="mt-4 text-2xl font-normal text-navy">Login to view your dashboard</h1>
        <p className="mt-2 text-sm text-slate-500">Your bookings, addresses and account settings live here.</p>
        <Link href="/login?next=/dashboard" className="btn-primary mt-6">Login with phone number</Link>
      </div>
    );
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good Morning" : hour < 17 ? "Good Afternoon" : "Good Evening";
  const area = location?.area || location?.city || areaState || "—";
  const displayName = [user.firstName, user.lastName].filter(Boolean).join(" ") || "Kaamdaar Customer";
  const initials = displayName.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();

  async function submitSuggestion(e: React.FormEvent) {
    e.preventDefault();
    if (suggestion.trim().length < 10) {
      setSuggestionStatus("Please write at least 10 characters.");
      return;
    }
    setSuggestionBusy(true);
    setSuggestionStatus("");
    try {
      const res = await fetch("/api/complaints", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issue: suggestion.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not send your suggestion");
      setSuggestion("");
      setSuggestionStatus("Thanks! Your suggestion has been sent to our team.");
    } catch (e) {
      setSuggestionStatus(e instanceof Error ? e.message : "Could not send your suggestion");
    } finally {
      setSuggestionBusy(false);
    }
  }

  return (
    <div className="min-h-[calc(100vh-80px)] bg-slate-50/80">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {(!profileComplete || setup) && (
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-medium">Complete your profile</p>
                <p className="mt-0.5 text-amber-800/80">Add your name before you create bookings. Email and photo are optional.</p>
              </div>
            </div>
            {activeSection !== "profile" && (
              <button
                type="button"
                onClick={() => setActiveSection("profile")}
                className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-normal text-white hover:bg-amber-600"
              >
                Complete profile
              </button>
            )}
          </div>
        )}
        {booked && (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-medium">Booking created</p>
              <p className="mt-0.5">Your Pro has been notified. Track it under My bookings.</p>
            </div>
          </div>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-[272px_minmax(0,1fr)]">
          {/* ── Sidebar ─────────────────────────────────── */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                {user.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.photo} alt={displayName} className="h-12 w-12 rounded-2xl object-cover ring-2 ring-orange-100" />
                ) : (
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#152E57] to-[#2E5C9A] text-sm font-medium text-white">
                    {initials || "K"}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{displayName}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" /> Kaamdaar Customer
                  </p>
                </div>
              </div>
              <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-slate-400" /> +91 {user.phone.replace("+91", "")}</p>
                <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-slate-400" /> <span className="truncate">{area}</span></p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
              <ProfileMenu activeSection={activeSection} onSelect={setActiveSection} />
            </div>

            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-blue-900"><HelpCircle className="h-4 w-4" /> Need help?</div>
              <p className="mt-1 text-xs leading-5 text-blue-900/70">Our support team is here for your account and bookings.</p>
              <Link href="/help" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
                Help &amp; support <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </aside>

          {/* ── Main content ───────────────────────────── */}
          <main className="min-w-0 space-y-6">
            <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0F2244] via-[#152E57] to-[#2E5C9A] p-6 text-white shadow-[0_20px_50px_-28px_rgba(6,47,88,0.55)] sm:p-7">
              <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-orange-500/20 blur-3xl" />
              <div className="relative flex flex-wrap items-end justify-between gap-5">
                <div className="min-w-0">
                  <p className="text-sm text-blue-100" style={{ color: "#dbeafe" }}>{greeting}, welcome back</p>
                  <h1 className="mt-1 text-2xl font-normal tracking-tight text-white sm:text-3xl" style={{ color: "#ffffff" }}>{displayName}</h1>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-blue-100/90">
                    <span className="flex items-center gap-1.5"><Phone className="h-4 w-4" /> +91 {user.phone.replace("+91", "")}</span>
                    <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" /> {area}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/services"
                    className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-normal text-white transition hover:bg-orange-600"
                  >
                    <Plus className="h-4 w-4" /> Book a Service
                  </Link>
                  <button
                    type="button"
                    onClick={() => setActiveSection("bookings")}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-normal text-white transition hover:bg-white/20"
                  >
                    <BookOpenText className="h-4 w-4" /> My Bookings
                  </button>
                </div>
              </div>
            </section>

            {activeSection === "overview" && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { label: "Active Bookings", value: stats.active, icon: Clock, tone: "bg-orange-50 text-orange-600" },
                    { label: "Upcoming", value: stats.upcoming, icon: CalendarDays, tone: "bg-blue-50 text-blue-600" },
                    { label: "Completed", value: stats.completed, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600" },
                    { label: "Saved Addresses", value: addressCount, icon: MapPin, tone: "bg-purple-50 text-purple-600" },
                  ].map(({ label, value, icon: Icon, tone }) => (
                    <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                      <span className={`grid h-9 w-9 place-items-center rounded-xl ${tone}`}><Icon className="h-4 w-4" /></span>
                      <p className="mt-3 text-2xl font-normal leading-none text-slate-900">{value}</p>
                      <p className="mt-1.5 text-xs text-slate-500">{label}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-orange-100 bg-gradient-to-r from-orange-50 to-amber-50 p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-500 text-white"><Gift className="h-4 w-4" /></span>
                      <div>
                        <h2 className="text-base font-medium text-slate-900">Refer &amp; Earn</h2>
                        <p className="mt-0.5 text-xs text-slate-600">Share your code. Earn 5 points for every new customer.</p>
                      </div>
                    </div>
                    <Link href="/refer" className="text-sm font-normal text-orange-600 hover:underline">How it works</Link>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <div className="rounded-xl border border-orange-200 bg-white px-4 py-2.5 font-mono text-sm font-medium text-slate-900">
                      {user.referralCode || "—"}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user.referralCode) return;
                        try { await navigator.clipboard.writeText(user.referralCode); } catch { /* ignore */ }
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 2000);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-normal text-white transition hover:bg-orange-600"
                    >
                      <Copy className="h-4 w-4" /> {copiedCode ? "Copied" : "Copy code"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user.referralCode) return;
                        const link = `${window.location.origin}/login?ref=${encodeURIComponent(user.referralCode)}`;
                        try { await navigator.clipboard.writeText(link); } catch { /* ignore */ }
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 2000);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl border border-orange-300 bg-white px-4 py-2.5 text-sm font-normal text-orange-700 transition hover:bg-orange-50"
                    >
                      <Share2 className="h-4 w-4" /> Copy referral link
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-slate-600">Points can be used in your next 3 bookings.</p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-medium text-slate-900">Quick actions</h2>
                      <p className="mt-0.5 text-xs text-slate-500">Everything you need, one tap away.</p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {[
                      { label: "Book a Service", desc: "Browse & book", href: "/services", icon: Plus, tone: "bg-orange-50 text-orange-600" },
                      { label: "My Bookings", desc: "Track & manage", section: "bookings" as Section, icon: BookOpenText, tone: "bg-blue-50 text-blue-600" },
                      { label: "Saved Addresses", desc: "Add or edit", section: "addresses" as Section, icon: MapPin, tone: "bg-purple-50 text-purple-600" },
                      { label: "Edit Profile", desc: "Name, photo, email", section: "profile" as Section, icon: UserRound, tone: "bg-emerald-50 text-emerald-600" },
                      { label: "Reviews & Feedback", desc: "Rate your Pros", section: "reviews" as Section, icon: Star, tone: "bg-amber-50 text-amber-600" },
                      { label: "Help & Support", desc: "We are here to help", href: "/help", icon: HelpCircle, tone: "bg-sky-50 text-sky-600" },
                    ].map((item) => {
                      const Icon = item.icon;
                      const inner = (
                        <>
                          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${item.tone}`}><Icon className="h-4 w-4" /></span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-slate-900">{item.label}</span>
                            <span className="mt-0.5 block truncate text-xs text-slate-500">{item.desc}</span>
                          </span>
                        </>
                      );
                      return item.href ? (
                        <Link key={item.label} href={item.href} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-sm">
                          {inner}
                        </Link>
                      ) : (
                        <button key={item.label} type="button" onClick={() => setActiveSection(item.section!)} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-sm">
                          {inner}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-medium text-slate-900">Recent bookings</h2>
                      <p className="mt-0.5 text-xs text-slate-500">Your latest service requests and their status.</p>
                    </div>
                    <button type="button" onClick={() => setActiveSection("bookings")} className="inline-flex items-center gap-1 text-sm font-normal text-orange-600 hover:underline">
                      View all <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                  {recentBookings.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center">
                      <p className="text-sm text-slate-600">You have no bookings yet.</p>
                      <Link href="/services" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-normal text-white hover:bg-orange-600">
                        <Plus className="h-4 w-4" /> Book a Service
                      </Link>
                    </div>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {recentBookings.map((b) => (
                        <Link key={b.id} href={`/track/${b.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 transition hover:border-orange-300 hover:bg-orange-50/30">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600"><CalendarDays className="h-5 w-5" /></span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-sm font-medium text-slate-900">{b.serviceName}</p>
                                <span className={`rounded-full px-2 py-0.5 text-[10px] uppercase ${STATUS_TONE[b.status]}`}>{STATUS_LABEL[b.status]}</span>
                              </div>
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {b.date} · {b.slot}{b.providerName ? ` · ${b.providerName}` : ""}
                              </p>
                            </div>
                          </div>
                          <span className="flex items-center gap-2 text-sm font-normal text-slate-900">
                            <IndianRupee className="h-3.5 w-3.5" />{b.amount}
                            <ArrowUpRight className="h-4 w-4 text-slate-400" />
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSection === "bookings" && (
              <div className="min-w-0">
                <MyBookings key={tab ?? "current"} initialTab={tab} />
              </div>
            )}

            {activeSection === "addresses" && <AddressBook />}

            {activeSection === "profile" && <ProfileDetails />}

            {activeSection === "reviews" && (
              <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" id="reviews">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-medium text-slate-900"><Star className="h-5 w-5 text-amber-500" /> Reviews &amp; feedback</h2>
                    <p className="mt-1 text-sm text-slate-500">Your submitted ratings and reviews, plus a place to rate completed bookings.</p>
                  </div>
                  <button type="button" onClick={() => setActiveSection("bookings")} className="text-sm font-normal text-orange-600 hover:underline">Rate a completed booking</button>
                </div>
                {reviews.length > 0 ? (
                  <div className="space-y-3">
                    {reviews.map((review) => (
                      <div key={review.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-normal text-slate-800">{(review as { service?: string }).service ?? "Service"}</p>
                          <span className="text-xs font-normal text-amber-600">Professional {review.providerRating ?? review.rating ?? 0}/5 · Service {review.serviceRating ?? 0}/5</span>
                        </div>
                        {review.text ? <p className="mt-1 text-sm text-slate-600">{review.text}</p> : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No reviews submitted yet.</p>
                )}
                {bookings.filter((b) => b.status === "completed" && b.paidAt && b.providerId).length > 0 && (
                  <div className="space-y-4">
                    <h3 className="text-sm font-normal text-slate-900">Rate your completed bookings</h3>
                    {bookings.filter((b) => b.status === "completed" && b.paidAt && b.providerId).map((b) => (
                      <div key={b.id} className="rounded-xl border border-slate-200 p-4">
                        <p className="text-sm font-normal text-slate-800">{b.serviceName}</p>
                        <BookingReviewPanel bookingId={b.id} serviceName={b.serviceName} onSaved={() => refreshReviews()} />
                      </div>
                    ))}
                  </div>
                )}
                <form onSubmit={submitSuggestion} className="space-y-3 border-t border-slate-100 pt-4">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-normal text-slate-700">Suggestion for improvement</span>
                    <textarea value={suggestion} onChange={(e) => setSuggestion(e.target.value)} rows={3} placeholder="Tell us what we can do better..." className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-orange-400" />
                  </label>
                  {suggestionStatus && <p className="text-sm font-normal text-slate-600">{suggestionStatus}</p>}
                  <button type="submit" disabled={suggestionBusy} className="inline-flex items-center gap-2 rounded-xl bg-[#0F2244] px-4 py-2.5 text-sm font-normal text-white transition hover:bg-[#2E5C9A] disabled:opacity-50">
                    <Send className="h-4 w-4" /> {suggestionBusy ? "Sending..." : "Send suggestion"}
                  </button>
                </form>
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="flex justify-center py-24 text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>}>
      <DashboardContent />
    </Suspense>
  );
}
