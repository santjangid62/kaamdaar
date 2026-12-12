"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Service = { id: string; name: string; category?: string };
type Notified = { id: string; name: string; distanceKm: number | null; tier: string };
type ProviderRow = {
  id: string;
  name: string;
  phone: string;
  services: string[];
  offersService: boolean;
  lat: number | null;
  lng: number | null;
  availability: string;
  tier: string;
  verified: boolean;
  distanceKm: number | null;
  notified: boolean;
  missed: boolean;
  rejected: boolean;
};
type Booking = {
  id: string;
  status: string;
  serviceName: string;
  originPoint?: { lat: number; lng: number };
  notifiedIds?: string[];
  missedProviderIds?: string[];
  rejectedProviderIds?: string[];
  dispatchRingKm?: number;
  dispatchNotifiedTotal?: number;
  dispatchFailedAt?: number;
  dispatchFailedMessage?: string;
  providerId?: string;
  offerExpiresAt?: number;
  events?: Array<{ at: number; actor: string; type: string; message: string }>;
};

export default function BookingTestPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [lat, setLat] = useState("26.9124");
  const [lng, setLng] = useState("75.7873");
  const [tier, setTier] = useState("both");
  const [booking, setBooking] = useState<Booking | null>(null);
  const [notified, setNotified] = useState<Notified[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/catalog").then((r) => r.json()).then((d) => {
      const list = (d.services ?? []).filter((s: Service & { parent?: string }) => !s.parent);
      setServices(list);
      if (list.length) setServiceId(list[0].id);
    });
  }, []);

  async function create() {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/admin/booking-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceId, lat: Number(lat), lng: Number(lng), tierPreference: tier }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setBooking(data.booking);
      setNotified(data.notified ?? []);
      setProviders(data.providers ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (!booking) return;
    const res = await fetch(`/api/admin/booking-test?id=${encodeURIComponent(booking.id)}`);
    const data = await res.json();
    if (res.ok) {
      setBooking(data.booking);
      setNotified(data.notified ?? []);
      setProviders(data.providers ?? []);
    }
  }

  useEffect(() => {
    if (!booking || booking.status !== "dispatched") return;
    const t = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(t);
  }, [booking?.id, booking?.status]);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-black">Booking dispatch test</h1>
        <Link href="/admin" className="text-sm text-blue-600">Back to admin</Link>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm font-semibold">Service
            <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="mt-1 w-full rounded-xl border p-2">
              {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">Latitude
            <input value={lat} onChange={(e) => setLat(e.target.value)} className="mt-1 w-full rounded-xl border p-2" />
          </label>
          <label className="text-sm font-semibold">Longitude
            <input value={lng} onChange={(e) => setLng(e.target.value)} className="mt-1 w-full rounded-xl border p-2" />
          </label>
          <label className="text-sm font-semibold">Tier
            <select value={tier} onChange={(e) => setTier(e.target.value)} className="mt-1 w-full rounded-xl border p-2">
              <option value="both">Both</option>
              <option value="premium">Premium</option>
              <option value="regular">Regular</option>
            </select>
          </label>
        </div>
        <button disabled={busy || !serviceId} onClick={() => void create()} className="rounded-xl bg-[#F28A1B] px-5 py-2 font-bold text-[#062F58] disabled:opacity-50">
          {busy ? "Creating…" : "Create test booking & dispatch"}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      {booking && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-black">Booking {booking.id}</h2>
            <p className="text-sm text-slate-600 mt-1">Status: <b>{booking.status}</b> · Ring: {booking.dispatchRingKm ?? 0} km · Notified total: {booking.dispatchNotifiedTotal ?? 0}</p>
            {booking.providerId && <p className="text-sm text-green-700 mt-1">Accepted by provider: {booking.providerId}</p>}
            {booking.dispatchFailedMessage && <p className="text-sm text-red-600 mt-1">{booking.dispatchFailedMessage}</p>}
            <button onClick={() => void refresh()} className="mt-3 rounded-xl border px-4 py-2 text-sm font-semibold">Refresh / advance</button>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-black mb-3">Providers notified in current ring ({notified.length})</h2>
            {notified.length === 0 ? <p className="text-sm text-slate-500">None yet.</p> : (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-slate-500"><th className="py-2">Name</th><th>Tier</th><th>Distance</th><th>ID</th></tr></thead>
                <tbody>
                  {notified.map((n) => (
                    <tr key={n.id} className="border-t">
                      <td className="py-2 font-semibold">{n.name}</td>
                      <td>{n.tier}</td>
                      <td>{n.distanceKm != null ? `${n.distanceKm} km` : "—"}</td>
                      <td className="text-xs text-slate-400">{n.id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="mt-3 text-xs text-slate-400">All notified: {(booking.notifiedIds ?? []).join(", ") || "—"}</p>
            <p className="text-xs text-slate-400">Missed: {(booking.missedProviderIds ?? []).join(", ") || "—"}</p>
            <p className="text-xs text-slate-400">Rejected: {(booking.rejectedProviderIds ?? []).join(", ") || "—"}</p>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-black mb-3">All providers (sorted by distance to customer)</h2>
            {providers.length === 0 ? <p className="text-sm text-slate-500">No providers.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-slate-500"><th className="py-2">Notified</th><th>Name</th><th>Mobile</th><th>Services</th><th>Lat / Lng</th><th>Availability</th><th>Distance</th><th>Tier</th></tr></thead>
                  <tbody>
                    {providers.map((p) => (
                      <tr key={p.id} className="border-t">
                        <td className="py-2 text-center">{p.notified ? "✅" : "—"}</td>
                        <td className="py-2 font-semibold">{p.name}</td>
                        <td className="text-xs text-slate-500">{p.phone}</td>
                        <td className="text-xs text-slate-500">{p.services.join(", ") || "—"}{p.offersService ? "" : " (no)"}</td>
                        <td className="text-xs text-slate-400">{p.lat != null && p.lng != null ? `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` : "—"}</td>
                        <td>{p.availability || "—"}</td>
                        <td>{p.distanceKm != null ? `${p.distanceKm} km` : "—"}</td>
                        <td>{p.tier || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-black mb-3">Dispatch events</h2>
            <ul className="space-y-1 text-xs text-slate-600">
              {(booking.events ?? []).map((e, i) => (
                <li key={i} className="border-b py-1">
                  <span className="font-semibold">{new Date(e.at).toLocaleTimeString()}</span> · {e.actor} · <b>{e.type}</b> — {e.message}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}