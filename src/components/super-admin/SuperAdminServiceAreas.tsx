"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MapPin, Plus, Trash2 } from "lucide-react";

type AreaRow = {
  id: string;
  country?: string;
  state?: string;
  district?: string;
  city?: string;
  locality?: string;
  pincode?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  active?: boolean;
};

const emptyForm = {
  country: "India",
  state: "Rajasthan",
  district: "",
  city: "",
  locality: "",
  pincode: "",
  lat: "",
  lng: "",
  radiusKm: "50",
  active: true,
};

export default function SuperAdminServiceAreas() {
  const [rows, setRows] = useState<AreaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch("/api/super-admin/service-areas", { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 401 ? "Session expired. Please sign in again." : "Could not load service areas");
      const d = await r.json();
      setRows(d.rows ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const r = await fetch("/api/super-admin/service-areas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error ?? "Create failed");
      }
      setShowForm(false);
      setForm({ ...emptyForm });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(row: AreaRow) {
    await fetch(`/api/super-admin/service-areas/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: row.active === false }),
    });
    await load();
  }

  async function remove(id: string) {
    if (!confirm("Delete this service area?")) return;
    await fetch(`/api/super-admin/service-areas/${id}`, { method: "DELETE" });
    await load();
  }

  const input = "mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm";
  const label = "text-xs font-normal text-slate-600";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-normal uppercase tracking-wider text-orange-600">
            <MapPin size={15} /> Super Admin
          </div>
          <h1 className="text-2xl font-normal tracking-tight text-navy">Service Areas</h1>
          <p className="mt-1 text-sm text-slate-500">Control where Kaamdaar services are available. Changes apply to web, apps and bookings.</p>
        </div>
        <button onClick={() => setShowForm((v) => !v)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2.5 text-xs font-normal text-white shadow-sm transition hover:bg-blue-700">
          <Plus size={14} /> New Area
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[["Total areas", rows.length], ["Active", rows.filter((r) => r.active !== false).length], ["Inactive", rows.filter((r) => r.active === false).length]].map(([label, value]) => (
          <div key={String(label)} className="card p-4">
            <p className="text-xs font-normal text-slate-500">{String(label)}</p>
            <p className="mt-1 text-2xl font-normal text-navy">{Number(value).toLocaleString("en-IN")}</p>
          </div>
        ))}
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {showForm && (
        <form onSubmit={create} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
          <label className={label}>Country<input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className={input} required /></label>
          <label className={label}>State<input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className={input} required /></label>
          <label className={label}>District<input value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className={input} /></label>
          <label className={label}>City<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={input} /></label>
          <label className={label}>Locality / area<input value={form.locality} onChange={(e) => setForm({ ...form, locality: e.target.value })} className={input} /></label>
          <label className={label}>PIN code<input value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} className={input} /></label>
          <label className={label}>Centre latitude<input value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} className={input} /></label>
          <label className={label}>Centre longitude<input value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} className={input} /></label>
          <label className={label}>Coverage radius (km)<input value={form.radiusKm} onChange={(e) => setForm({ ...form, radiusKm: e.target.value })} className={input} /></label>
          <div className="flex items-center gap-3 sm:col-span-3">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-normal text-white disabled:opacity-50">
              {saving && <Loader2 size={14} className="animate-spin" />} Create
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-normal text-slate-600">Cancel</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="rounded-xl border bg-white p-10 text-center text-sm text-slate-500">Loading…</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b text-slate-400">
                <th className="px-4 py-3">City / District</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Country</th>
                <th className="px-4 py-3">Locality</th>
                <th className="px-4 py-3">PIN</th>
                <th className="px-4 py-3">Radius</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-slate-50">
                  <td className="px-4 py-3 font-normal text-[#102a56]">{[r.city, r.district].filter(Boolean).join(" / ") || "—"}</td>
                  <td className="px-4 py-3">{r.state || "—"}</td>
                  <td className="px-4 py-3">{r.country || "—"}</td>
                  <td className="px-4 py-3">{r.locality || "—"}</td>
                  <td className="px-4 py-3">{r.pincode || "—"}</td>
                  <td className="px-4 py-3">{r.radiusKm ?? 50} km</td>
                  <td className="px-4 py-3">
                    <button onClick={() => void toggle(r)} className={`rounded-full px-2 py-1 text-[10px] font-normal ${r.active === false ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                      {r.active === false ? "Inactive" : "Active"}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => void remove(r.id)} className="text-red-600 hover:text-red-800"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-6 text-center text-sm text-slate-400">No service areas configured yet.</p>}
        </div>
      )}
    </div>
  );
}
