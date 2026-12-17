"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  MapPin,
  RefreshCcw,
  ShieldCheck,
  ShoppingCart,
  Star,
  Video,
  XCircle,
} from "lucide-react";
import { useApp } from "../../../components/AppProvider";
import BookingReviewPanel from "../../../components/BookingReviewPanel";
import DispatchMap, { type MapProviderMarker } from "../../../components/DispatchMap";
import { fill, useLang } from "../../../lib/i18n";
import { commissionOf } from "../../../lib/dispatch";
import { haversineKm } from "../../../lib/geo";
import { addServicesToBooking, fetchBookingInvoice, listBookings, listServiceCatalog, updateBooking } from "../../../lib/store";
import type { Booking, GeoPoint, Service } from "../../../lib/types";

const STEPS = [
  "dispatched",
  "enroute",
  "arrived",
  "in_progress",
  "pending_confirm",
  "completed",
] as const;

function mmss(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function TrackView() {
  const params = useParams<{ bookingId: string }>();
  const { user, ready, location, refreshUser } = useApp();
  const { s } = useLang();
  const d = s.dispatch;

  const [booking, setBooking] = useState<Booking | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartServices, setCartServices] = useState<Service[]>([]);
  const [cartSelected, setCartSelected] = useState<string[]>([]);
  const [cartError, setCartError] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) return;
    const list = await listBookings(user.id);
    setBooking(list.find((b) => b.id === params.bookingId) ?? null);
    setLoaded(true);
  }, [user, params.bookingId]);

  useEffect(() => {
    if (!ready || !user) return;
    let active = true;
    const load = async () => {
      const list = await listBookings(user.id);
      if (!active) return;
      setBooking(list.find((b) => b.id === params.bookingId) ?? null);
      setLoaded(true);
    };
    void load();
    const timer = window.setInterval(() => void load(), 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [ready, user, params.bookingId]);

  // Arrival is confirmed only by the Provider app after its fresh GPS point
  // reaches the customer geofence; the customer screen never simulates arrival.

  /* elapsed clock while the work runs */
  const bookingStatus = booking?.status ?? null;
  useEffect(() => {
    if (!bookingStatus || !["in_progress", "dispatched", "arrived", "pending_confirm"].includes(bookingStatus)) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [bookingStatus]);

  const origin = useMemo<GeoPoint | null>(() => {
    if (!booking) return null;
    if (booking.originPoint) return booking.originPoint;
    if (typeof booking.address.lat === "number" && typeof booking.address.lng === "number") {
      return { lat: booking.address.lat, lng: booking.address.lng };
    }
    return location ? { lat: location.lat, lng: location.lng } : null;
  }, [booking, location]);

  const activePoint = useMemo<GeoPoint | null>(() => {
    if (!booking || !origin) return null;
    // Never fabricate a moving marker: show only the last GPS point reported by the Provider app.
    return booking.livePoint ?? booking.providerPoint ?? null;
  }, [booking, origin]);

  const markers: MapProviderMarker[] = useMemo(() => {
    if (!booking || !activePoint) return [];
    return [
      {
        id: booking.providerId || "pro",
        point: activePoint,
        rating: booking.providerProfile?.rating ?? 4.8,
        name: booking.providerProfile?.name ?? "Pro",
        moving: booking.status === "enroute",
      },
    ];
  }, [booking, activePoint]);

  /* ----------------------------- actions ----------------------------- */

  async function cancelBooking() {
    if (!booking) return;
    if (!window.confirm(s.bookings.cancelConfirmBooking)) return;
    setBusy(true);
    try {
      await updateBooking(booking.userId, booking.id, { status: "cancelled" });
      await refresh();
      // Cancelling can suspend the account after repeated cancellations; pull
      // the fresh account status so the UI reflects it right away.
      void refreshUser();
    } finally {
      setBusy(false);
    }
  }

  async function openProviderCart() {
    if (!booking || !booking.providerId) return;
    setCartBusy(true);
    setCartError(null);
    try {
      const catalogue = await listServiceCatalog();
      const existing = new Set((booking.serviceItems ?? []).map((item) => item.id));
      const allowed = new Set(booking.providerServices ?? []);
      setCartServices(catalogue.filter((service) => allowed.has(service.id) && !existing.has(service.id)));
      setCartSelected([]);
      setCartOpen(true);
    } catch (error) {
      setCartError(error instanceof Error ? error.message : "Could not load this provider's services.");
    } finally {
      setCartBusy(false);
    }
  }

  async function addProviderCartItems() {
    if (!booking || cartSelected.length === 0) return;
    setCartBusy(true);
    setCartError(null);
    try {
      await addServicesToBooking(booking.id, cartSelected);
      setCartOpen(false);
      setCartSelected([]);
      await refresh();
    } catch (error) {
      setCartError(error instanceof Error ? error.message : "Unable to update this booking.");
    } finally {
      setCartBusy(false);
    }
  }

  /* ------------------------------ views ------------------------------ */

  if (!ready || (user && !loaded)) {
    return (
      <div className="flex justify-center py-24 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="text-2xl font-normal text-navy">{d.loginToBook}</h1>
        <Link href={`/login?next=/track/${params.bookingId}`} className="btn-primary mt-6">
          {s.nav.login}
        </Link>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="text-lg font-normal text-slate-900">{s.providers.notFound}</p>
        <Link href="/profile?tab=current" className="btn-primary mt-6">
          {d.viewBookings}
        </Link>
      </div>
    );
  }

  const status = booking.status;
  const isOnline = booking.deliveryMode === "online";
  const pro = booking.providerProfile;
  const otpValue = status === "arrived" ? booking.startOtp : status === "pending_confirm" ? booking.completeOtp : undefined;
  const otpExpiresAt = status === "arrived" ? booking.startOtpExpiresAt : status === "pending_confirm" ? booking.completeOtpExpiresAt : undefined;
  const otpRemaining = otpExpiresAt ? Math.max(0, otpExpiresAt - now) : 0;
  const dispatchSecondsLeft = Math.max(0, Math.ceil(((booking.dispatchDeadlineAt ?? (booking.createdAt + 5 * 60_000)) - now) / 1000));
  const etaLeft = Math.max(1, booking.etaMinutes ?? 8);
  const stepIdx =
    status === "accepted"
      ? STEPS.indexOf("enroute")
      : status === "scheduled"
        ? -1
        : STEPS.indexOf(status as (typeof STEPS)[number]);
  const ONLINE_STEPS = ["dispatched", "accepted", "in_progress", "pending_confirm", "completed"] as const;
  const onlineStepIdx = ONLINE_STEPS.indexOf(status as (typeof ONLINE_STEPS)[number]);

  // live tracking: real distance from the Pro's last GPS ping, plus the audit
  // trail the server wrote for this job
  const livePoint = booking.livePoint ?? null;
  const liveDistanceKm = livePoint && origin ? haversineKm(livePoint, origin) : null;
  const recentEvents = (booking.events ?? []).slice(-4).reverse();

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      {otpValue && otpExpiresAt && otpRemaining > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="service-otp-title">
          <section className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-orange-50 text-orange-600"><ShieldCheck className="h-6 w-6" /></div>
            <h2 id="service-otp-title" className="mt-3 text-lg font-normal text-navy">{status === "arrived" ? "Service start OTP" : "Work completion OTP"}</h2>
            <p className="mt-1 text-sm text-slate-500">{status === "arrived" ? "Provider ke pahunchne par ye code share karein." : "Kaam verify karne ke liye ye code provider ko batayein."}</p>
            <p className="mt-5 rounded-2xl bg-offwhite py-4 font-mono text-4xl font-normal tracking-[0.35em] text-slate-900">{otpValue}</p>
            <p className="mt-3 text-xs font-normal text-orange-700">OTP expires in {mmss(otpRemaining)}</p>
            <p className="mt-1 text-[11px] text-slate-400">Expired hone par naya OTP automatically generate hoga.</p>
          </section>
        </div>
      )}
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-normal uppercase tracking-wide text-slate-400">
            {s.bookings.title}
          </p>
          <h1 className="text-2xl font-normal tracking-tight text-navy">
            {booking.serviceName}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {booking.date} · {booking.slot} · ₹{booking.amount}
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-normal uppercase text-slate-600">
          {s.bookings.status[status]}
        </span>
      </div>

      {status === "dispatched" && !booking.dispatchFailedAt && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4">
          <div className="min-w-0 flex-1"><p className="font-normal text-orange-950">Searching nearby Kaamdaar Pros</p><p className="mt-1 text-sm text-orange-800">We notify available professionals in expanding 1 km rings. Each ring gets up to 60 seconds.</p><div className="mt-3 flex flex-wrap gap-2 text-xs font-normal text-orange-900"><span className="rounded-full bg-white px-3 py-1.5">Search radius: {Math.max(1, Math.min(5, booking.dispatchRingKm ?? booking.dispatchRadiusKm ?? 1))} / 5 km</span><span className="rounded-full bg-white px-3 py-1.5">Providers notified: {booking.dispatchNotifiedTotal ?? booking.notifiedIds?.length ?? 0}</span><span className="rounded-full bg-white px-3 py-1.5">This ring: {booking.notifiedIds?.length ?? 0}</span></div></div>
          <span className="rounded-full bg-white px-3 py-2 font-mono text-lg font-normal text-orange-800">{mmss(dispatchSecondsLeft * 1000)}</span>
        </div>
      )}
      {booking.dispatchFailedAt && (
        <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-5">
          <p className="font-normal text-red-900">We’re sorry — no professional accepted your booking</p>
          <p className="mt-2 text-sm leading-6 text-red-800">{booking.dispatchFailedMessage || "Maaf kijiye, 5 minute tak koi professional aapki booking accept nahi kar saka. Kripya dobara booking karein ya support se sampark karein."}</p>
          <p className="mt-2 text-xs font-normal text-red-700">No provider has been assigned and no service visit has been confirmed.</p>
        </div>
      )}

      {/* online class stepper */}
      {isOnline && !booking.dispatchFailedAt && status !== "cancelled" && onlineStepIdx >= 0 && (
        <ol className="mt-4 flex flex-wrap gap-1.5">
          {ONLINE_STEPS.map((st, i) => (
            <li key={st} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-normal ${i < onlineStepIdx ? "bg-green-50 text-green-700" : i === onlineStepIdx ? "bg-flame text-navy" : "bg-slate-100 text-slate-400"}`}>
              {i < onlineStepIdx && <CheckCircle2 className="h-3.5 w-3.5" />}
              {s.bookings.status[st] ?? st.replaceAll("_", " ")}
            </li>
          ))}
        </ol>
      )}
      {/* stepper */}
      {!isOnline && stepIdx >= 0 && !booking.dispatchFailedAt && (
        <ol className="mt-4 flex flex-wrap gap-1.5">
          {STEPS.map((st, i) => (
            <li
              key={st}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-normal ${
                i < stepIdx
                  ? "bg-green-50 text-green-700"
                  : i === stepIdx
                    ? "bg-flame text-navy"
                    : "bg-slate-100 text-slate-400"
              }`}
            >
              {i < stepIdx && <CheckCircle2 className="h-3.5 w-3.5" />}
              {s.bookings.status[st]}
            </li>
          ))}
        </ol>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        {/* ---------------- map / live track ---------------- */}
        <div className="space-y-4">
          {!isOnline && origin && (status === "enroute" || status === "arrived" || status === "in_progress" || status === "accepted") ? (
            <DispatchMap
              className="h-[42vh] min-h-[300px] w-full"
              center={origin}
              user={origin}
              providers={markers}
              radiusKm={1.5}
            />
          ) : (
            <div className="card flex items-center gap-3 p-5 text-sm text-slate-500">
              {isOnline ? <Video className="h-5 w-5 shrink-0 text-indigo-600" /> : <MapPin className="h-5 w-5 shrink-0 text-flame-600" />}
              {isOnline ? <span><b className="text-slate-800">Online live class</b>{booking.notes ? ` · Topic: ${booking.notes}` : " · Teacher will start the class from their dashboard"}</span> : `${booking.address.label}, ${booking.address.city}`}
            </div>
          )}

          {/* online class status banner */}
          {isOnline && status === "accepted" && (
            <div className="card p-5">
              <p className="flex items-center gap-2 font-normal text-indigo-900"><Video className="h-5 w-5" /> Teacher accepted your online class</p>
              <p className="mt-1 text-sm text-indigo-800">{pro?.name ?? "Your teacher"} jaldi class start karega. Class start hone par yahan status update ho jayega.</p>
            </div>
          )}
          {isOnline && status === "pending_confirm" && (
            <div className="card border-orange-200 bg-orange-50 p-5">
              <p className="font-normal text-orange-900">Class complete — completion OTP shared with teacher</p>
              <p className="mt-1 text-sm text-orange-800">Teacher ko upar dikh raha OTP batayein. Teacher verify karte hi class complete ho jayegi.</p>
            </div>
          )}
          {/* ETA banner */}
          {!isOnline && (status === "enroute" || status === "accepted") && (
            <div className="card overflow-hidden p-0">
              <div className="flex items-center gap-3 bg-navy p-4 text-white">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-flame/20">
                  <Clock className="h-5 w-5 text-flame-400" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-normal text-blue-100">{d.onTheWay}</p>
                  <p className="text-lg font-normal">
                    {fill(d.etaIn, { n: etaLeft })}
                  </p>
                </div>
                <span className="ml-auto rounded-full bg-white/10 px-3 py-1 text-xs font-normal">
                  {d.liveTrack}
                </span>
              </div>
              <div className="px-4 py-3">
                <p className="text-xs font-normal text-slate-600">
                  Live GPS updates are shown on the map as the Professional moves.
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                  <MapPin className="h-3.5 w-3.5 text-flame-600" /> {d.sharedLocation}
                </p>
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  {liveDistanceKm != null ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 font-normal text-green-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                      Pro is {liveDistanceKm.toFixed(2)} km away · live GPS
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 font-normal text-slate-500">
                      Waiting for the Pro&apos;s GPS
                    </span>
                  )}
                  {booking.navigationStartedAt && (
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 font-normal text-blue-700">
                      Navigation started
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* what actually happened on this job (server-written events) */}
          {recentEvents.length > 0 && (
            <div className="card p-4">
              <h2 className="text-sm font-normal text-navy">Activity</h2>
              <ol className="mt-2 space-y-2">
                {recentEvents.map((ev) => (
                  <li key={ev.id} className="flex items-start gap-2 text-xs text-slate-600">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-flame" />
                    <span className="min-w-0 flex-1">
                      <span className="font-normal text-slate-800">{ev.title}</span>
                      {ev.detail ? ` — ${ev.detail}` : ""}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">
                      {new Date(ev.at).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* in-progress live clock */}
          {status === "in_progress" && booking.startedAt && (
            <div className="card flex items-center gap-3 border-green-200 bg-green-50 p-5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-green-100">
                <RefreshCcw className="h-5 w-5 animate-spin text-green-700" />
              </span>
              <div>
                <p className="font-normal text-green-900">{d.workStarted}</p>
                <p className="text-sm text-green-700">{d.workStartedSub}</p>
              </div>
              <span className="ml-auto font-mono text-xl font-normal text-green-800">
                {mmss(now - booking.startedAt)}
              </span>
            </div>
          )}

          {/* cancellation before start */}
          {((status === "enroute" || status === "arrived") || (isOnline && status === "accepted")) && (
            <button
              type="button"
              onClick={() => void cancelBooking()}
              disabled={busy}
              className="btn-ghost w-full justify-center text-red-600"
            >
              <XCircle className="h-4 w-4" /> {d.cancelBooking}
            </button>
          )}
        </div>

        {/* ---------------- right rail cards ---------------- */}
        <div className="space-y-4">
          {/* accepted Pro's profile */}
          {pro && status !== "cancelled" && (
            <div className="card p-5">
              <div className="flex items-start gap-3">
                {pro.profilePhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pro.profilePhoto} alt={pro.name} className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-blue-100" />
                ) : (
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-blue-700 text-base font-normal text-white">
                    {pro.name
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-normal text-slate-900">{pro.name}</h3>
                    {pro.verified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-normal text-blue-700">
                        <BadgeCheck className="h-3 w-3" /> {d.verified}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-normal ${
                        pro.policeVerified
                          ? "bg-green-100 text-green-700"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3" />
                      {pro.policeVerified ? d.policeVerified : d.notPolice}
                    </span>
                  </div>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="flex items-center gap-1 font-normal text-amber-600">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {pro.rating} · {fill(d.reviewsCount, { n: pro.reviewCount })}
                    </span>
                    <span className="font-normal text-navy">
                      {fill(d.hourlyRate, { n: pro.hourlyRate })}
                    </span>
                    <span>{fill(d.jobsCount, { n: pro.jobs })}</span>
                  </p>
                  {pro.policeVerified && pro.policeVerificationDoc && (
                    <a
                      href={pro.policeVerificationDoc}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-normal text-emerald-700 hover:bg-emerald-100"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> View police verification certificate
                    </a>
                  )}
                </div>
              </div>
              {pro.reviews.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {pro.reviews.map((rv) => (
                    <li
                      key={rv.author + rv.text}
                      className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 ring-1 ring-slate-200"
                    >
                      <span className="flex items-center gap-1.5 font-normal text-slate-800">
                        {rv.author}
                        <span className="flex items-center gap-0.5 font-normal text-amber-600">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          {rv.rating}
                        </span>
                      </span>
                      <p className="mt-0.5">{rv.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* provider-specific service cart: available until work starts */}
          {pro && ["accepted", "scheduled", "enroute", "arrived"].includes(status) && (
            <div className="card p-5">
              <h2 className="flex items-center gap-2 font-normal text-navy">
                <ShoppingCart className="h-5 w-5 text-flame-600" /> Add services from this Provider
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Only services offered by {pro.name} can be added. They stay in this booking and its final invoice.
              </p>
              <button type="button" onClick={() => void openProviderCart()} disabled={cartBusy}
                className="btn-ghost mt-3 w-full justify-center">
                {cartBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
                Add Service to Cart
              </button>
              {cartError && <p role="alert" className="mt-2 text-xs font-normal text-red-600">{cartError}</p>}
              {cartOpen && (
                <div className="mt-4 rounded-xl border border-slate-200 p-3">
                  <p className="text-sm font-normal text-slate-800">Choose additional services</p>
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                    {cartServices.length === 0 ? (
                      <p className="text-sm text-slate-500">This provider has no other services available to add.</p>
                    ) : cartServices.map((service) => (
                      <label key={service.id} className="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 p-3">
                        <input type="checkbox" checked={cartSelected.includes(service.id)}
                          onChange={(event) => setCartSelected((current) => event.target.checked
                            ? [...current, service.id]
                            : current.filter((id) => id !== service.id))} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-normal text-slate-800">{service.name}</span>
                          <span className="block text-xs text-slate-500">{service.duration || "Duration as required"}</span>
                        </span>
                        <span className="text-sm font-normal text-navy">₹{service.price}</span>
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3">
                    <span className="text-sm font-normal text-slate-700">Added total</span>
                    <span className="font-normal text-flame-700">₹{cartServices.filter((service) => cartSelected.includes(service.id)).reduce((sum, service) => sum + service.price, 0)}</span>
                  </div>
                  {cartError && <p role="alert" className="mt-2 text-xs font-normal text-red-600">{cartError}</p>}
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="btn-ghost flex-1 justify-center" onClick={() => setCartOpen(false)}>Cancel</button>
                    <button type="button" className="btn-primary flex-1 justify-center" disabled={cartBusy || cartSelected.length === 0}
                      onClick={() => void addProviderCartItems()}>
                      {cartBusy ? "Adding…" : "Add to this booking"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {status === "completed" && !booking.paidAt && (
            <div className="card p-5 text-sm text-slate-600">
              {isOnline ? "Online class complete ho gayi. Teacher payment report karega, phir Admin verify karke invoice ready karega." : "Work completion verified. Provider se payment collection confirmation ka intezaar hai."}
            </div>
          )}

          {/* paid → done */}
          {status === "completed" && booking.paidAt && (
            <div className="rounded-2xl border border-green-200 bg-green-50 p-6 text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-green-100">
                <CheckCircle2 className="h-7 w-7 text-green-700" />
              </span>
              <h2 className="mt-3 text-xl font-normal text-green-900">{d.paidTitle}</h2>
              <p className="mt-1 text-sm text-green-800">
                {fill(d.paidNote, {
                  amt: booking.amount,
                  method: booking.paymentMethod === "upi" ? d.payUpi : d.payCash,
                  comm: booking.commission ?? commissionOf(booking.amount),
                })}
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <button type="button" disabled={invoiceBusy} onClick={async () => {
                  setInvoiceBusy(true);
                  try {
                    const blob = await fetchBookingInvoice(booking.id);
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url; a.download = `Kaamdaar-Invoice-${booking.id}.pdf`; a.click();
                    URL.revokeObjectURL(url);
                  } catch (e) { window.alert(e instanceof Error ? e.message : "Invoice could not be downloaded."); }
                  finally { setInvoiceBusy(false); }
                }} className="btn-primary justify-center">
                  <Download className="h-4 w-4" /> {invoiceBusy ? "Preparing invoice…" : "Download invoice"}
                </button>
                <Link href="/profile?tab=current&booked=1" className="btn-ghost justify-center">
                  {d.viewBookings}
                </Link>
                <Link href="/services" className="btn-ghost justify-center">
                  {s.common.browse}
                </Link>
              </div>
              <div className="mt-4 text-left">
                <BookingReviewPanel bookingId={booking.id} serviceName={booking.serviceName} />
              </div>
            </div>
          )}

          {/* scheduled for later */}
          {status === "scheduled" && (
            <div className="card p-5 text-center">
              <p className="font-normal text-navy">{s.bookings.status.scheduled}</p>
              <p className="mt-1 text-sm text-slate-500">
                {fill(d.scheduleNote, { date: booking.date, time: booking.slot })}
              </p>
            </div>
          )}

          {/* dispatched (arrived here directly) */}
          {status === "dispatched" && (
            <div className="card p-5 text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-flame-600" />
              <p className="mt-2 font-normal text-navy">{d.searching}</p>
              <p className="mt-1 text-sm text-slate-500">{d.searchingNote}</p>
              <Link
                href={`/services/${booking.serviceId}/providers?date=${booking.date}&time=${encodeURIComponent(booking.slot)}`}
                className="btn-primary mt-4 justify-center"
              >
                {d.sendRequest}
              </Link>
            </div>
          )}

          {/* cancelled */}
          {status === "cancelled" && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
              <XCircle className="mx-auto h-8 w-8 text-red-500" />
              <p className="mt-2 font-normal text-red-700">{d.bookingCancelled}</p>
              <Link href="/services" className="btn-ghost mt-4 justify-center">
                {s.common.browse}
              </Link>
            </div>
          )}
        </div>
      </div>

    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 text-center text-sm text-slate-400">Loading…</div>
      }
    >
      <TrackView />
    </Suspense>
  );
}