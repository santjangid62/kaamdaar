"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  MapPin,
  Phone,
  Send,
  Star,
  UserRound,
  WalletCards,
} from "lucide-react";
import { useApp } from "../../components/AppProvider";
import { useLang } from "../../lib/i18n";
import ProfileDetails from "../../components/ProfileDetails";
import AddressBook from "../../components/AddressBook";
import MyBookings from "../../components/MyBookings";
import ProfileMenu from "../../components/ProfileMenu";
import BookingReviewPanel from "../../components/BookingReviewPanel";
import { listAddresses, listBookings, listMyReviews } from "../../lib/store";
import type { Booking } from "../../lib/types";
import type { BookingReview } from "../../lib/store";

function DashboardContent() {
  const params = useSearchParams();
  const { user, ready, location, refreshUser } = useApp();
  const { s } = useLang();
  const setup = params.get("setup") === "1";
  const profileComplete = !!user?.firstName?.trim();
  const booked = params.get("booked") === "1";
  const [activeSection, setActiveSection] = useState(params.get("section") ?? (booked ? "bookings" : "profile"));
  const rawTab = params.get("tab");
  const tab = rawTab && ["current", "upcoming", "previous"].includes(rawTab) ? (rawTab as "current" | "upcoming" | "previous") : undefined;

  const [areaState, setAreaState] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [reviews, setReviews] = useState<BookingReview[]>([]);
  const [suggestion, setSuggestion] = useState("");
  const [suggestionBusy, setSuggestionBusy] = useState(false);
  const [suggestionStatus, setSuggestionStatus] = useState("");

  useEffect(() => {
    if (booked) document.getElementById("bookings")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [booked]);

  useEffect(() => {
    if (!user || profileComplete) return;
    if (activeSection === "bookings") setActiveSection("profile");
  }, [user, profileComplete, activeSection]);

  useEffect(() => {
    if (!user) return;
    if (location?.area || location?.city) return;
    void listAddresses(user.id).then((rows) => {
      const first = rows.find((r) => r.isDefault) ?? rows[0];
      if (first) setAreaState(first.area || first.city || "");
    }).catch(() => undefined);
  }, [user, location]);

  useEffect(() => {
    if (!user) return;
    void listBookings(user.id).then(setBookings).catch(() => undefined);
  }, [user]);

  const refreshReviews = () => {
    if (!user) return;
    void listMyReviews().then((rows) => setReviews(rows)).catch(() => undefined);
  };

  useEffect(() => {
    if (!user) return;
    let active = true;
    void listMyReviews().then((rows) => { if (active) setReviews(rows); }).catch(() => undefined);
    return () => { active = false; };
  }, [user]);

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
    <div className="min-h-[calc(100vh-80px)] bg-offwhite">
      <div className="section-shell py-8 sm:py-10">
        {(!profileComplete || setup) && <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><CheckCircle2 className="h-5 w-5 shrink-0" /><div><p className="font-normal">Complete your profile</p><p className="mt-0.5">Your number is verified and saved. Add your name below before you can view or create bookings — email and photo are optional.</p></div></div>}
        {booked && <div className="mb-5 flex items-start gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-800"><CheckCircle2 className="h-5 w-5 shrink-0" /><div><p className="font-normal">Booking created</p><p className="mt-0.5">Your Pro has been notified. Track it under My bookings below.</p></div></div>}

        <section className="sticky top-20 z-20 mb-6 overflow-hidden rounded-3xl bg-gradient-to-r from-navy via-blue-700 to-blue-600 p-5 text-white shadow-[0_20px_50px_-24px_rgba(6,47,88,0.55)] sm:p-6">
          <p className="text-sm font-normal text-blue-100">{greeting}, welcome back</p>
          <h1 className="mt-1 text-2xl font-normal tracking-tight sm:text-3xl">{displayName}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-blue-100">
            <span className="flex items-center gap-1.5"><Phone className="h-4 w-4" /> +91 {user.phone.replace("+91", "")}</span>
            <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" /> {area}</span>
          </div>
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-blue-50/80 via-white to-orange-50/80 p-4 shadow-[var(--shadow-card)]">
              <p className="px-2 pb-3 text-xs font-normal uppercase tracking-wider text-slate-400">Account menu</p>
              <ProfileMenu activeSection={activeSection} onSelect={setActiveSection} />
            </div>
            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
              <div className="flex items-center gap-2 text-sm font-normal text-blue-900"><WalletCards className="h-4 w-4" /> Need help?</div>
              <p className="mt-1 text-xs leading-5 text-blue-800/70">Our support team is here if you need help with your account or bookings.</p>
              <Link href="/help" className="mt-3 inline-flex items-center gap-1 text-xs font-normal text-blue-700">Help & support <ArrowUpRight className="h-3 w-3" /></Link>
            </div>
          </aside>
          <main className="min-w-0">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_24px_60px_-28px_rgba(15,23,42,0.3)]">
              <div className="h-2 bg-gradient-to-r from-blue-600 via-indigo-500 to-orange-400" />
              <div className="p-4 sm:p-6">
                {activeSection === "addresses" && <AddressBook />}
                {activeSection === "bookings" && <MyBookings key={tab ?? "current"} initialTab={tab} />}
                {activeSection === "reviews" && (
                  <section className="space-y-5" id="reviews">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="flex items-center gap-2 text-base font-normal text-navy"><Star className="h-5 w-5 text-amber-500" /> Reviews &amp; feedback</h2>
                      <button type="button" onClick={() => setActiveSection("bookings")} className="text-sm font-normal text-blue-700 hover:underline">Rate a completed booking</button>
                    </div>
                    <p className="text-sm leading-6 text-slate-600">Your submitted ratings and reviews, plus a place to rate completed bookings.</p>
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
                        <h3 className="text-sm font-normal text-navy">Rate your completed bookings</h3>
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
                        <textarea value={suggestion} onChange={(e) => setSuggestion(e.target.value)} rows={3} placeholder="Tell us what we can do better..." className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-blue-400" />
                      </label>
                      {suggestionStatus && <p className="text-sm font-normal text-slate-600">{suggestionStatus}</p>}
                      <button type="submit" disabled={suggestionBusy} className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2.5 text-sm font-normal text-white transition hover:bg-[#1749AA] disabled:opacity-50">
                        <Send className="h-4 w-4" /> {suggestionBusy ? "Sending..." : "Send suggestion"}
                      </button>
                    </form>
                  </section>
                )}
                {activeSection === "profile" && <ProfileDetails />}
              </div>
            </div>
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
