"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { MapPin, RefreshCw, Navigation, Users, Phone, Clock3, Search, X } from "lucide-react";
import type { LiveCustomer } from "../../../../components/admin/live-provider-map";

const LiveProviderMap = dynamic(() => import("../../../../components/admin/live-provider-map"), { ssr: false });

type CustomerRow = LiveCustomer & { activeBookingService: string };

function mapUrl(point: { lat: number; lng: number }) {
  return `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`;
}
function freshness(at: number | null) {
  if (!at) return "Location not received yet";
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  return seconds < 60 ? `Updated ${seconds}s ago` : `Updated ${Math.floor(seconds / 60)}m ago`;
}

const STATUS: Record<LiveCustomer["status"], { label: string; color: string; dot: string }> = {
  online: { label: "Online", color: "bg-sky-100 text-sky-800", dot: "bg-sky-600" },
  stale: { label: "GPS stale", color: "bg-red-100 text-red-800", dot: "bg-red-600" },
  offline: { label: "Offline", color: "bg-slate-100 text-slate-700", dot: "bg-slate-500" },
};
const FILTERS = ["all", "online", "booking", "stale", "offline"] as const;
type Filter = (typeof FILTERS)[number];

export default function AdminLiveCustomersPage() {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/admin/live-customers", { cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 401 ? "Admin login required." : "Unable to load live customers.");
        const data = (await response.json()) as { customers?: CustomerRow[] };
        if (active) {
          setCustomers(data.customers ?? []);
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

  const counts = useMemo(() => ({
    online: customers.filter((c) => c.status === "online").length,
    booking: customers.filter((c) => c.activeBookingId).length,
    stale: customers.filter((c) => c.status === "stale").length,
    offline: customers.filter((c) => c.status === "offline").length,
  }), [customers]);
  const filterLabel = (option: Filter) =>
    option === "all" ? "All" : option === "booking" ? "In booking" : STATUS[option].label;

  const mapped = useMemo(() => customers.filter((c) => typeof c.lat === "number" && typeof c.lng === "number"), [customers]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return customers.filter((customer) => {
      if (filter === "booking" && !customer.activeBookingId) return false;
      if (filter !== "all" && filter !== "booking" && customer.status !== filter) return false;
      if (!needle) return true;
      return [customer.name, customer.phone, customer.address, customer.activeBookingService]
        .some((value) => value.toLowerCase().includes(needle));
    });
  }, [customers, filter, query]);
  const filtersActive = filter !== "all" || query.trim() !== "";

  return (
    <div className="space-y-5">
      <div className="max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-normal uppercase tracking-wider text-blue-700">Kaamdaar Admin</p>
            <h1 className="mt-1 text-2xl font-normal text-slate-900">Online Customers</h1>
            <p className="mt-1 text-sm text-slate-500">Customer locations refresh every 5 seconds. A customer shows as online when logged in on the app or active in the last 10 minutes. Old GPS is marked stale.</p>
          </div>
          <div className="rounded-xl bg-white px-4 py-3 text-sm font-normal text-slate-700 shadow-sm">
            <Users className="mr-2 inline h-4 w-4" /> {mapped.length} customers mapped · {counts.online} online
          </div>
        </div>
        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(["online", "booking", "stale", "offline"] as const).map((status) => (
            <div key={status} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <span className={`rounded-full px-2 py-1 text-xs font-normal ${status === "booking" ? "bg-amber-100 text-amber-800" : STATUS[status].color}`}>{filterLabel(status)}</span>
              <p className="mt-2 text-2xl font-normal text-slate-900">{counts[status]}</p>
            </div>
          ))}
        </div>
        <section className="mb-8 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-normal text-slate-900"><MapPin className="mr-2 inline h-4 w-4 text-blue-700" /> City-wide Jaipur customer locations</h2>
            <span className="text-xs text-slate-500">Round C pins show customer status. Click a pin to see the customer name, phone and address.</span>
          </div>
          <LiveProviderMap providers={[]} customers={customers} bookings={[]} onSelect={() => undefined} />
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
            {(["online", "stale", "offline"] as const).map((status) => (
              <span key={status} className="inline-flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-full ${STATUS[status].dot}`} />{STATUS[status].label}</span>
            ))}
          </div>
        </section>

        <section className="mb-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-normal text-slate-900">Customer directory</h2>
            <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-normal text-sky-700">{visible.length} of {customers.length} customers</span>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
            <div className="inline-flex flex-wrap overflow-hidden rounded-lg border border-slate-200">
              {FILTERS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setFilter(option)}
                  aria-pressed={filter === option}
                  className={`px-3 py-1.5 text-xs font-normal transition ${filter === option ? "bg-navy text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                >
                  {option === "all" ? `All (${customers.length})` : `${filterLabel(option)} (${counts[option]})`}
                </button>
              ))}
            </div>
            <label className="relative flex min-w-[200px] flex-1 items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, phone, address or service"
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400"
              />
            </label>
            {filtersActive && (
              <button
                type="button"
                onClick={() => { setFilter("all"); setQuery(""); }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" /> Clear
              </button>
            )}
          </div>

          {loading ? <p className="py-8 text-center text-slate-500">Loading live customers…</p> :
            customers.length === 0 && !error ? <p className="rounded-xl bg-white p-6 text-sm text-slate-500">No customer records found.</p> :
            visible.length === 0 ? <p className="rounded-xl bg-white p-6 text-sm text-slate-500">No customers match this filter.</p> :
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((customer) => (
                <div key={customer.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-normal text-slate-900">{customer.name}</span>
                    <span className={`rounded-full px-2 py-1 text-[11px] font-normal ${customer.activeBookingId ? (customer.status === "online" ? "bg-amber-100 text-amber-800" : STATUS[customer.status].color) : STATUS[customer.status].color}`}>{customer.activeBookingId ? `${STATUS[customer.status].label} · In booking` : STATUS[customer.status].label}</span>
                  </div>
                  <span className="mt-2 block text-sm text-slate-600"><Phone className="mr-1 inline h-3.5 w-3.5" />{customer.phone || "Phone unavailable"}</span>
                  {customer.address && <span className="mt-1 block text-xs text-slate-500">{customer.address}</span>}
                  {customer.activeBookingService && (
                    <span className="mt-1 block text-xs text-amber-700">Booking: {customer.activeBookingService} ({customer.activeBookingId})</span>
                  )}
                  <span className="mt-1 block text-xs text-slate-500"><Clock3 className="mr-1 inline h-3 w-3" />{customer.status === "online" ? (customer.lastSeenAt ? freshness(customer.lastSeenAt) : "Logged in on the app") : customer.status === "offline" ? "Not logged in and no location" : freshness(customer.lastSeenAt)}</span>
                  {typeof customer.lat === "number" && typeof customer.lng === "number" ?
                    <a className="mt-2 inline-flex items-center gap-1 text-xs font-normal text-sky-700 underline" href={mapUrl({ lat: customer.lat, lng: customer.lng })} target="_blank" rel="noreferrer"><Navigation className="h-3 w-3" /> {customer.lat.toFixed(5)}, {customer.lng.toFixed(5)}</a> :
                    <span className="mt-2 block text-xs text-slate-400">Location not received yet</span>}
                </div>
              ))}
            </div>}
        </section>
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400"><RefreshCw className="h-3.5 w-3.5" /> Auto-refresh every 5 seconds · Last refresh: {lastRefresh ? new Date(lastRefresh).toLocaleTimeString() : "—"}</p>
      </div>
    </div>
  );
}
