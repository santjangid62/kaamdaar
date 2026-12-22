"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, CalendarDays, Clock, Download, IndianRupee, MapPin, Repeat, Share2, Zap, X } from "lucide-react";
import { useApp } from "./AppProvider";
import { fill, useLang } from "../lib/i18n";
import { bookingBill } from "../lib/billing";
import { fetchBookingInvoice, refreshBookings, serverNow, updateBooking } from "../lib/store";
import BookingReviewPanel from "./BookingReviewPanel";
import type { Booking, BookingTab } from "../lib/types";

type CustomerBookingTab = BookingTab | "cancelled";

function bucket(booking: Booking): CustomerBookingTab {
  if (booking.status === "cancelled") return "cancelled";
  if (booking.status === "completed") return "previous";
  if (booking.mode === "scheduled" || booking.status === "scheduled") return "upcoming";
  return "current";
}

function scheduledChangeAllowed(booking: Booking): boolean {
  if (booking.mode !== "scheduled" || !["scheduled", "accepted", "dispatched"].includes(booking.status)) return false;
  const match = String(booking.slot ?? "").match(/(\\d{1,2})(?::(\\d{2}))?\\s*(AM|PM)?/i);
  if (!match || !/^\\d{4}-\\d{2}-\\d{2}$/.test(booking.date ?? "")) return false;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const meridiem = match[3]?.toUpperCase();
  if (minute > 59 || hour > 23 || (meridiem && (hour < 1 || hour > 12))) return false;
  if (meridiem === "AM" && hour === 12) hour = 0;
  if (meridiem === "PM" && hour !== 12) hour += 12;
  const start = new Date(`${booking.date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`).getTime();
  return Number.isFinite(start) && Date.now() < start - 2 * 60 * 60_000;
}

function hhmmss(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function tabLabels(s: (typeof import("../lib/strings").en)["bookings"]): Record<CustomerBookingTab, string> {
  return {
    current: s.tabs[0],
    upcoming: s.tabs[1],
    previous: s.tabs[2],
    cancelled: s.cancelledTab,
  };
}

const STATUS_STYLE: Record<Booking["status"], string> = {
  dispatched: "bg-amber-50 text-amber-700",
  accepted: "bg-blue-50 text-blue-700",
  scheduled: "bg-amber-50 text-amber-700",
  enroute: "bg-indigo-50 text-indigo-700",
  arrived: "bg-indigo-50 text-indigo-700",
  in_progress: "bg-indigo-50 text-indigo-700",
  pending_confirm: "bg-purple-50 text-purple-700",
  completed: "bg-green-50 text-green-700",
  cancelled: "bg-red-50 text-red-600",
};

const LIVE_STATUSES = new Set<Booking["status"]>([
  "accepted",
  "enroute",
  "arrived",
  "in_progress",
  "pending_confirm",
]);

export default function MyBookings({ initialTab, onReviewSaved }: { initialTab?: BookingTab; onReviewSaved?: () => void }) {
  const { user, ready, refreshUser } = useApp();
  const { s } = useLang();
  const d = s.dispatch;
  const b = s.bookings;
  const TAB_LABEL = tabLabels(s.bookings);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tab, setTab] = useState<CustomerBookingTab>(initialTab ?? "current");
  const [notice, setNotice] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">(() => typeof window !== "undefined" && !("Notification" in window) ? "unsupported" : "default");
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlots, setRescheduleSlots] = useState<Array<{ start: string; end: string; availableProviderCount: number }>>([]);
  const [rescheduleSlot, setRescheduleSlot] = useState("");
  const [rescheduleBusy, setRescheduleBusy] = useState(false);
  const [rescheduleError, setRescheduleError] = useState("");
  const [invoiceBusyId, setInvoiceBusyId] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(serverNow()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const previousBookings = useRef<Map<string, { status: Booking["status"]; dispatchFailedAt?: number; startOtp?: string; completeOtp?: string }> | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!user) {
      previousBookings.current = null;
      return;
    }
    let active = true;
    const refresh = async () => {
      try {
        const latest = await refreshBookings(user.id);
        if (!active) return;
        const previous = previousBookings.current;
        if (previous) {
          for (const booking of latest) {
            const old = previous.get(booking.id);
            const newlyFailed = Boolean(old && !old.dispatchFailedAt && booking.dispatchFailedAt);
            const statusChanged = Boolean(old && old.status !== booking.status);
            const startOtpChanged = Boolean(old && booking.status === "arrived" && booking.startOtp && old.startOtp !== booking.startOtp);
            const completionOtpChanged = Boolean(old && booking.status === "pending_confirm" && booking.completeOtp && old.completeOtp !== booking.completeOtp);
            if (newlyFailed || statusChanged || startOtpChanged || completionOtpChanged) {
              const message = startOtpChanged
                ? fill(b.notifStartOtp, { name: booking.serviceName, otp: booking.startOtp ?? "" })
                : completionOtpChanged
                  ? fill(b.notifCompleteOtp, { name: booking.serviceName, otp: booking.completeOtp ?? "" })
                  : newlyFailed
                    ? booking.mode === "scheduled"
                      ? b.notifScheduledCancelled
                      : b.notifNoProvider
                    : `${booking.serviceName}: ${b.status[booking.status]}`;
              setNotice(message);
              if (noticeTimer.current) clearTimeout(noticeTimer.current);
              noticeTimer.current = setTimeout(() => setNotice(null), 7000);
              if ("Notification" in window && Notification.permission === "granted") {
                try {
                  new Notification(b.notifTitle, {
                    body: message,
                    tag: `kaamdaar-booking-${booking.id}`,
                  });
                } catch { /* browser notification may be unavailable in this context */ }
              }
            }
          }
        }
        previousBookings.current = new Map(latest.map((booking) => [booking.id, {
          status: booking.status, dispatchFailedAt: booking.dispatchFailedAt,
          startOtp: booking.startOtp, completeOtp: booking.completeOtp,
        }]));
        setBookings(latest);
      } catch {
        // Keep the last good booking list during network/auth restoration.
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, [user, b.status]);

  async function enableNotifications() {
    if (!("Notification" in window)) {
      setNotificationPermission("unsupported");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    if (permission === "granted") {
      setNotice(b.notificationsEnabled);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), 7000);
    }
  }

  async function loadRescheduleSlots(booking: Booking, date: string) {
    if (!user || !booking.originPoint || !date) {
      setRescheduleError(b.missingLocation);
      return;
    }
    setRescheduleBusy(true);
    setRescheduleError("");
    setRescheduleSlots([]);
    setRescheduleSlot("");
    try {
      const params = new URLSearchParams({
        serviceId: booking.serviceId,
        date,
        lat: String(booking.originPoint.lat),
        lng: String(booking.originPoint.lng),
      });
      const response = await fetch(`/api/booking-slots?${params.toString()}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || b.slotsLoadError);
      const slots = (data.slots ?? []) as Array<{ start: string; end: string; availableProviderCount: number }>;
      setRescheduleSlots(slots);
      if (!slots.length) setRescheduleError(b.noSlots);
    } catch (error) {
      setRescheduleError(error instanceof Error ? error.message : b.slotsGenericError);
    } finally {
      setRescheduleBusy(false);
    }
  }

  async function cancelScheduledBooking(booking: Booking) {
    if (!user || !window.confirm(b.cancelConfirm)) return;
    setRescheduleBusy(true);
    setRescheduleError("");
    try {
      const updated = await updateBooking(user.id, booking.id, {
        status: "cancelled",
        cancellationReason: "Cancelled by customer",
      });
      if (!updated) throw new Error(b.cancelFailedRefresh);
      setBookings((current) => current.map((row) => row.id === updated.id ? updated : row));
      setRescheduleId(null);
      setNotice(b.cancelledNotice);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), 7000);
      // Cancelling can suspend the account after repeated cancellations.
      void refreshUser();
    } catch (error) {
      setRescheduleError(error instanceof Error ? error.message : b.cancelFailed);
    } finally {
      setRescheduleBusy(false);
    }
  }

  async function confirmReschedule(booking: Booking) {
    if (!user || !rescheduleDate || !rescheduleSlot) return;
    setRescheduleBusy(true);
    setRescheduleError("");
    try {
      const updated = await updateBooking(user.id, booking.id, { date: rescheduleDate, slot: rescheduleSlot });
      if (!updated) throw new Error(b.rescheduleFailedRefresh);
      setBookings((current) => current.map((row) => row.id === updated.id ? updated : row));
      setRescheduleId(null);
      setRescheduleSlots([]);
      setRescheduleSlot("");
      setNotice(b.rescheduledNotice);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), 7000);
    } catch (error) {
      setRescheduleError(error instanceof Error ? error.message : b.rescheduleFailed);
    } finally {
      setRescheduleBusy(false);
    }
  }

  const grouped = useMemo(() => {
    const g: Record<CustomerBookingTab, Booking[]> = { current: [], upcoming: [], previous: [], cancelled: [] };
    bookings.forEach((b) => g[bucket(b)].push(b));
    g.current.sort((a, b) => {
      const aIsLive = Boolean(a.providerId) && LIVE_STATUSES.has(a.status);
      const bIsLive = Boolean(b.providerId) && LIVE_STATUSES.has(b.status);
      if (aIsLive !== bIsLive) return aIsLive ? -1 : 1;
      const aTime = a.enrouteAt ?? a.acceptedAt ?? a.createdAt;
      const bTime = b.enrouteAt ?? b.acceptedAt ?? b.createdAt;
      return bTime - aTime;
    });
    return g;
  }, [bookings]);

  // guard against an unknown tab reaching us from the URL
  const active: CustomerBookingTab = grouped[tab] ? tab : "current";

  if (!ready || !user) return null;

  return (
    <section className="card p-6 sm:p-7" id="bookings">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-normal text-slate-900">{s.bookings.title}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {notificationPermission === "default" && (
            <button type="button" onClick={() => void enableNotifications()} className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 px-3 py-1.5 text-xs font-normal text-blue-700 hover:bg-blue-50">
              <Bell className="h-3.5 w-3.5" /> {s.bookings.enableNotifications}
            </button>
          )}
          {notificationPermission === "granted" && (
            <span className="inline-flex items-center gap-1 text-xs font-normal text-green-700"><Bell className="h-3.5 w-3.5" /> {s.bookings.notificationsOn}</span>
          )}
          <Link href="/services" className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-flame-400 via-flame to-flame-600 px-5 py-2.5 text-sm font-semibold text-navy shadow-lg shadow-flame/30 transition-all duration-200 hover:scale-105 hover:shadow-xl hover:shadow-flame/40">
            {s.bookings.newBooking}
          </Link>
        </div>
      </div>
      {notice && (
        <div role="status" aria-live="polite" className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-normal text-blue-900">
          <span className="flex items-center gap-2"><Bell className="h-4 w-4 shrink-0" />{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={b.dismiss} className="rounded p-1 hover:bg-blue-100"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="mt-4 flex gap-1.5 border-b border-slate-100 pb-3">
        {(Object.keys(TAB_LABEL) as CustomerBookingTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={
              active === t
                ? "whitespace-nowrap rounded-full bg-blue-600 px-3 py-1.5 text-xs font-normal text-white sm:text-sm"
                : "whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-normal text-slate-500 hover:bg-slate-100 sm:text-sm"
            }
          >
            {TAB_LABEL[t]} ({grouped[t].length})
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {grouped[active].length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center">
            <p className="font-normal text-slate-700">
              {fill(s.bookings.none, { tab: TAB_LABEL[active] })}
            </p>
            <Link href="/services" className="btn-primary mt-4">
              {s.bookings.browse}
            </Link>
          </div>
        )}

        {grouped[active].map((b) => {
          const bill = bookingBill(b);
          const liveTimer = b.startedAt && (b.status === "in_progress" || b.status === "pending_confirm");
          const canTrack = (active === "current" || (active === "upcoming" && b.mode === "scheduled")) && ((Boolean(b.providerId) && LIVE_STATUSES.has(b.status)) || (b.status === "dispatched" && !b.dispatchFailedAt));
          const card = (
            <div className={`rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 ${canTrack ? "hover:border-blue-400 hover:bg-blue-50/40" : "hover:border-blue-300"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <CalendarDays className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-normal text-slate-900">{b.serviceName}</h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-normal uppercase ${STATUS_STYLE[b.status]}`}
                  >
                    {b.dispatchFailedAt ? s.bookings.noProvider : s.bookings.status[b.status]}
                  </span>
                  {b.mode === "instant" && <Zap className="h-3.5 w-3.5 text-amber-500" />}
                  {b.mode === "recurring" && <Repeat className="h-3.5 w-3.5 text-indigo-500" />}
                </div>
                {b.providerName ? (
                  <p className="mt-1 text-sm text-slate-500">
                    {s.bookings.pro} {b.providerName}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-slate-500">{b.dispatchFailedAt ? (b.mode === "scheduled" ? s.bookings.notifScheduledCancelled : s.bookings.notifNoProvider) : d.searching}</p>
                )}
                </div>
              </div>
              <span className="flex items-center gap-1 font-normal text-slate-900">
                <IndianRupee className="h-3.5 w-3.5" />
                {b.amount}
              </span>
            </div>
            <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 sm:grid-cols-3">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" /> {b.date}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> {b.slot}
              </span>
              <span className="flex items-center gap-1.5 truncate">
                <MapPin className="h-3.5 w-3.5 shrink-0" /> {b.address.label}, {b.address.city}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <span>
                Base ₹{bill.subtotal}{bill.discount > 0 ? ` − discount ₹${bill.discount}` : ""} + GST ₹{bill.totalGst} = <b className="text-slate-900">₹{bill.grandTotal}</b>
                {b.paymentMethod ? ` · ${b.paymentMethod.toUpperCase()}` : ""}
                {b.paymentReference ? ` · Ref ${b.paymentReference}` : ""}
                {b.paymentStatus === "reported" ? " · Admin verification pending" : b.paymentStatus === "disputed" ? " · Payment disputed" : ""}
              </span>
              {liveTimer && <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 font-mono font-normal text-green-700">⏱ {hhmmss(clock - (b.startedAt ?? 0))}</span>}
            </div>
            {scheduledChangeAllowed(b) && (
              <div className="mt-3 border-t border-slate-100 pt-3">
                {rescheduleId !== b.id ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => {
                      setRescheduleId(b.id);
                      setRescheduleDate(new Date().toLocaleDateString("en-CA"));
                      setRescheduleSlots([]);
                      setRescheduleSlot("");
                      setRescheduleError("");
                      void loadRescheduleSlots(b, new Date().toLocaleDateString("en-CA"));
                    }} className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-normal text-blue-700 hover:bg-blue-50">
                      {s.bookings.reschedule}
                    </button>
                    <button type="button" disabled={rescheduleBusy} onClick={() => void cancelScheduledBooking(b)}
                      className="rounded-lg border border-red-200 px-3 py-2 text-xs font-normal text-red-700 hover:bg-red-50">
                      {s.bookings.cancelBooking}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                    <label className="block text-xs font-normal text-slate-700">{s.bookings.chooseNewDate}</label>
                    <input type="date" min={new Date().toLocaleDateString("en-CA")} value={rescheduleDate}
                      onChange={(event) => {
                        const next = event.target.value;
                        setRescheduleDate(next);
                        void loadRescheduleSlots(b, next);
                      }} className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm" />
                    {rescheduleBusy && <p className="text-xs text-slate-500">{s.bookings.loadingSlots}</p>}
                    {rescheduleSlots.length > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        {rescheduleSlots.map((available) => (
                          <button key={available.start} type="button" onClick={() => setRescheduleSlot(available.start)}
                            className={`rounded-lg border p-2 text-left text-xs ${rescheduleSlot === available.start ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-200 bg-white"}`}>
                            <span className="block font-normal">{available.start} – {available.end}</span>
                            <span className="text-slate-500">{fill(s.bookings.providersCount, { count: available.availableProviderCount })}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {rescheduleError && <p role="alert" className="text-xs text-amber-700">{rescheduleError}</p>}
                    <div className="flex flex-wrap gap-2">
                      {canTrack && <Link href={`/track/${b.id}`} className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-normal text-blue-700">{s.bookings.trackBooking}</Link>}
                      <button type="button" disabled={!rescheduleSlot || rescheduleBusy} onClick={() => void confirmReschedule(b)}
                        className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-normal text-white disabled:opacity-50">{s.bookings.confirmNewSlot}</button>
                      <button type="button" disabled={rescheduleBusy} onClick={() => setRescheduleId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-600">{s.bookings.cancelAction}</button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {canTrack && (
              <p className="mt-3 flex items-center justify-end gap-1.5 text-xs font-normal text-blue-700">
                <MapPin className="h-3.5 w-3.5" /> {d.liveTrack}
              </p>
            )}
            {b.status === "completed" && Boolean(b.paidAt) && Boolean(b.providerId) && (<>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={invoiceBusyId === b.id} onClick={async () => {
                  setInvoiceBusyId(b.id);
                  try {
                    const blob = await fetchBookingInvoice(b.id);
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url; a.download = `Kaamdaar-Invoice-${b.id}.pdf`; a.click();
                    URL.revokeObjectURL(url);
                  } catch (e) { window.alert(e instanceof Error ? e.message : "Invoice could not be downloaded."); }
                  finally { setInvoiceBusyId(null); }
                }} className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-normal text-blue-700 hover:bg-blue-100 disabled:opacity-50">
                  <Download className="h-3.5 w-3.5" /> {invoiceBusyId === b.id ? "Preparing..." : "Download invoice"}
                </button>
                <button type="button" disabled={invoiceBusyId === b.id} onClick={async () => {
                  setInvoiceBusyId(b.id);
                  try {
                    const blob = await fetchBookingInvoice(b.id);
                    const file = new File([blob], `Kaamdaar-Invoice-${b.id}.pdf`, { type: "application/pdf" });
                    if (navigator.canShare && navigator.canShare({ files: [file] })) {
                      await navigator.share({ title: "Kaamdaar invoice", files: [file] });
                    } else {
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url; a.download = `Kaamdaar-Invoice-${b.id}.pdf`; a.click();
                      URL.revokeObjectURL(url);
                    }
                  } catch (e) { if ((e as Error)?.name !== "AbortError") window.alert(e instanceof Error ? e.message : "Invoice could not be shared."); }
                  finally { setInvoiceBusyId(null); }
                }} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  <Share2 className="h-3.5 w-3.5" /> Share invoice
                </button>
              </div>
              <BookingReviewPanel bookingId={b.id} serviceName={b.serviceName} onSaved={onReviewSaved} />
            </>)}
            </div>
          );

          return canTrack && b.mode !== "scheduled" ? (
            <Link key={b.id} href={`/track/${b.id}`} className="group block rounded-xl focus-visible:outline-blue-600" aria-label={`${b.serviceName}: ${d.liveTrack}`}>
              {card}
            </Link>
          ) : (
            <article key={b.id}>{card}</article>
          );
        })}
      </div>
    </section>
  );
}
