"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { MapPin, RefreshCw, Navigation, Users, Phone, AlertTriangle, Clock3 } from "lucide-react";
import type { LiveProvider, LiveBookingLocation } from "../../../components/admin/live-provider-map";

const LiveProviderMap = dynamic(() => import("../../../components/admin/live-provider-map"), { ssr: false });

type Point = { lat: number; lng: number; accuracy?: number };
type LiveBooking = {
  id: string; serviceName: string; status: string; phone: string; providerName: string;
  providerPhone?: string; address?: { label?: string; city?: string; line1?: string };
  customerLivePoint: Point | null; customerPingAt: number | null;
  providerLivePoint: Point | null; providerPingAt: number | null;
};

function mapUrl(point: Point) {
  return `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`;
}
function freshness(at: number | null) {
  if (!at) return "Location not received yet";
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  return seconds < 60 ? `Updated ${seconds}s ago` : `Updated ${Math.floor(seconds / 60)}m ago`;
}
function isStale(at: number | null) {
  return !at || Date.now() - at > 30_000;
}

const STATUS: Record<LiveProvider["status"], { label: string; color: string }> = {
  available: { label: "Available", color: "bg-emerald-100 text-emerald-800" },
  busy: { label: "Busy", color: "bg-amber-100 text-amber-800" },
  offline: { label: "Offline", color: "bg-slate-100 text-slate-700" },
  stale: { label: "GPS stale", color: "bg-red-100 text-red-800" },
};

export default function AdminLiveLocationsPage() {
  const [bookings, setBookings] = useState<LiveBooking[]>([]);
  const [providers, setProviders] = useState<LiveProvider[]>([]);
  const [selectedProvider, setSelectedProvider] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/admin/live-locations", { cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 401 ? "Admin login required." : "Unable to load live locations.");
        const data = (await response.json()) as { bookings?: LiveBooking[]; providers?: LiveProvider[] };
        if (active) {
          setBookings(data.bookings ?? []);
          setProviders(data.providers ?? []);
          setError("");
          setLastRefresh(Date.now());
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Network error");
      } finally {
        if (active) setLoading(false);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const bookingLocations = useMemo<LiveBookingLocation[]>(() => bookings.map((booking) => ({
    id: booking.id,
    serviceName: booking.serviceName,
    customer: booking.customerLivePoint,
    provider: booking.providerLivePoint,
  })), [bookings]);

  const counts = useMemo(() => ({
    available: providers.filter((p) => p.status === "available").length,
    busy: providers.filter((p) => p.status === "busy").length,
    offline: providers.filter((p) => p.status === "offline").length,
    stale: providers.filter((p) => p.status === "stale").length,
  }), [providers]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-normal uppercase tracking-wider text-blue-700">Kaamdaar Admin</p>
            <h1 className="mt-1 text-2xl font-normal text-slate-900">Jaipur live provider map</h1>
            <p className="mt-1 text-sm text-slate-500">Provider locations refresh every 5 seconds. GPS older than 90 seconds is marked stale.</p>
          </div>
          <div className="rounded-xl bg-white px-4 py-3 text-sm font-normal text-slate-700 shadow-sm">
            <Users className="mr-2 inline h-4 w-4" /> {providers.length} providers mapped
          </div>
        </div>
        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(["available", "busy", "offline", "stale"] as const).map((status) => (
            <div key={status} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <span className={`rounded-full px-2 py-1 text-xs font-normal ${STATUS[status].color}`}>{STATUS[status].label}</span>
              <p className="mt-2 text-2xl font-normal text-slate-900">{counts[status]}</p>
            </div>
          ))}
        </div>
        <section className="mb-8 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-normal text-slate-900"><MapPin className="mr-2 inline h-4 w-4 text-blue-700" /> City-wide Jaipur provider locations</h2>
            <span className="text-xs text-slate-500">Provider pins show status; C = customer, P = provider; dashed line = direct GPS separation</span>
          </div>
          <LiveProviderMap providers={providers} bookings={bookingLocations} selectedId={selectedProvider} onSelect={setSelectedProvider} />
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
            {(["available", "busy", "offline", "stale"] as const).map((status) => (
              <span key={status} className="inline-flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-full ${status === "available" ? "bg-emerald-600" : status === "busy" ? "bg-amber-500" : status === "offline" ? "bg-slate-500" : "bg-red-600"}`} />{STATUS[status].label}</span>
            ))}
          </div>
        </section>

        <section className="mb-8">
          <h2 className="mb-3 text-lg font-normal text-slate-900">Provider directory</h2>
          {providers.length === 0 && !loading ? <p className="rounded-xl bg-white p-6 text-sm text-slate-500">No Jaipur providers with saved GPS coordinates were found.</p> :
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {providers.map((provider) => (
                <button type="button" key={provider.id} onClick={() => setSelectedProvider(provider.id)}
                  className={`rounded-xl border bg-white p-4 text-left shadow-sm transition hover:border-blue-400 ${selectedProvider === provider.id ? "border-blue-500 ring-2 ring-blue-100" : "border-slate-200"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-normal text-slate-900">{provider.name}</span>
                    <span className={`rounded-full px-2 py-1 text-[11px] font-normal ${STATUS[provider.status].color}`}>{STATUS[provider.status].label}</span>
                  </div>
                  <span className="mt-2 block text-sm text-slate-600"><Phone className="mr-1 inline h-3.5 w-3.5" />{provider.phone || "Phone unavailable"}</span>
                  <span className="mt-1 block text-xs text-slate-500"><Clock3 className="mr-1 inline h-3 w-3" />{freshness(provider.lastSeenAt)}</span>
                  <span className="mt-1 block text-xs text-slate-400">{provider.lat.toFixed(5)}, {provider.lng.toFixed(5)}</span>
                </button>
              ))}
            </div>}
        </section>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-normal text-slate-900">Active booking tracking</h2>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-normal text-blue-700">{bookings.length} active bookings</span>
          </div>
          {loading && <p className="py-8 text-center text-slate-500">Loading live bookings…</p>}
          {!loading && !error && bookings.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">No active bookings right now.</div>}
          <div className="space-y-4">
            {bookings.map((booking) => {
              const providerStale = isStale(booking.providerPingAt);
              const customerStale = isStale(booking.customerPingAt);
              return (
                <article key={booking.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-normal text-slate-900">{booking.serviceName}</h3>
                      <p className="mt-1 text-xs text-slate-500">Booking {booking.id} · {booking.status.replaceAll("_", " ")}</p>
                      <p className="mt-1 text-xs text-slate-500">Customer {booking.phone || "—"} · Provider {booking.providerName || "Not assigned"}</p>
                      {booking.providerPhone && <a className="mt-1 inline-flex items-center gap-1 text-xs font-normal text-blue-700 underline" href={`tel:${booking.providerPhone}`}><Phone className="h-3 w-3" /> {booking.providerPhone}</a>}
                    </div>
                    <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-normal text-blue-700">{booking.address?.label || "Service address"}{booking.address?.city ? `, ${booking.address.city}` : ""}</span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <section className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                      <div className="flex items-center gap-2 font-normal text-emerald-800"><MapPin className="h-4 w-4" /> Customer live location</div>
                      {booking.customerLivePoint ? <>
                        <p className="mt-2 text-xs text-slate-600">{booking.customerLivePoint.lat.toFixed(6)}, {booking.customerLivePoint.lng.toFixed(6)}</p>
                        <p className="mt-1 text-xs text-slate-500">{freshness(booking.customerPingAt)}</p>
                        {customerStale && <p className="mt-1 inline-flex items-center gap-1 text-xs font-normal text-amber-700"><AlertTriangle className="h-3 w-3" /> GPS may be stale</p>}
                        <a className="mt-3 inline-flex items-center gap-2 text-sm font-normal text-emerald-800 underline" href={mapUrl(booking.customerLivePoint)} target="_blank" rel="noreferrer">Open customer on map <Navigation className="h-4 w-4" /></a>
                      </> : <p className="mt-2 text-xs text-slate-500">Waiting for customer GPS permission and first location update.</p>}
                    </section>
                    <section className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                      <div className="flex items-center gap-2 font-normal text-blue-800"><MapPin className="h-4 w-4" /> Provider live location</div>
                      {booking.providerLivePoint ? <>
                        <p className="mt-2 text-xs text-slate-600">{booking.providerLivePoint.lat.toFixed(6)}, {booking.providerLivePoint.lng.toFixed(6)}</p>
                        <p className="mt-1 text-xs text-slate-500">{freshness(booking.providerPingAt)}</p>
                        {providerStale && <p className="mt-1 inline-flex items-center gap-1 text-xs font-normal text-amber-700"><AlertTriangle className="h-3 w-3" /> GPS may be stale</p>}
                        <a className="mt-3 inline-flex items-center gap-2 text-sm font-normal text-blue-800 underline" href={mapUrl(booking.providerLivePoint)} target="_blank" rel="noreferrer">Open provider on map <Navigation className="h-4 w-4" /></a>
                      </> : <p className="mt-2 text-xs text-slate-500">Provider location not received yet.</p>}
                    </section>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400"><RefreshCw className="h-3.5 w-3.5" /> Auto-refresh every 5 seconds · Last refresh: {lastRefresh ? new Date(lastRefresh).toLocaleTimeString() : "—"} · Customer GPS is shared only while a booking is active.</p>
      </div>
    </main>
  );
}
