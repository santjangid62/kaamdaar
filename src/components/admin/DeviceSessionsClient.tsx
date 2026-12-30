"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { LogOut, Monitor, RefreshCw, Search, X } from "lucide-react";

type DeviceSessionRow = {
  id: string;
  name: string;
  phone: string;
  role: string;
  deviceName: string;
  deviceId: string;
  location: string;
  loginAt: string;
  lastSeenAt: string;
  expiresAt: string;
  status: string;
  active: boolean;
};

type Kpis = { active: number; customers: number; providers: number; total: number };

export default function DeviceSessionsClient() {
  const [rows, setRows] = useState<DeviceSessionRow[]>([]);
  const [kpis, setKpis] = useState<Kpis>({ active: 0, customers: 0, providers: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "Customer" | "Provider">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "Active" | "Logged out" | "Expired">("all");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/device-sessions", { cache: "no-store" });
      const data = await res.json().catch(() => ({})) as { rows?: DeviceSessionRow[]; kpis?: Kpis; error?: string };
      if (!res.ok) throw new Error(data.error || "Could not load device sessions");
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setKpis(data.kpis ?? { active: 0, customers: 0, providers: 0, total: 0 });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load device sessions");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(timer);
  }, [load]);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (roleFilter !== "all" && row.role !== roleFilter) return false;
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!needle) return true;
      return [row.name, row.phone, row.deviceName, row.deviceId, row.location, row.role, row.status]
        .some((value) => value.toLowerCase().includes(needle));
    });
  }, [rows, roleFilter, statusFilter, query]);
  const filtersActive = roleFilter !== "all" || statusFilter !== "all" || query.trim() !== "";

  async function revoke(row: DeviceSessionRow) {
    if (!window.confirm(`Log out ${row.name} (${row.deviceName}) from the app? They can log in again afterwards.`)) return;
    setBusyId(row.id);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/admin/device-sessions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id }),
      });
      const data = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not log out the device");
      setNotice(`Logged out ${row.name} from ${row.deviceName}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not log out the device");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-normal tracking-tight text-navy">Logged-in Devices</h1>
          <p className="mt-1 text-sm text-slate-500">
            Where customer and provider app accounts are logged in, with device, location and login details. Log out a device to free the account for a new device.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-sm hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          ["Active sessions", kpis.active],
          ["Active customers", kpis.customers],
          ["Active providers", kpis.providers],
          ["Total records", kpis.total],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-normal text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-normal text-navy">{value}</p>
          </div>
        ))}
      </div>

      {(error || notice) && (
        <p className={`rounded-lg px-3 py-2 text-sm ${error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"}`}>
          {error || notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
          {(["all", "Customer", "Provider"] as const).map((role) => {
            const count = role === "all" ? rows.length : rows.filter((r) => r.role === role).length;
            return (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                aria-pressed={roleFilter === role}
                className={`px-3 py-1.5 text-xs font-normal transition ${
                  roleFilter === role ? "bg-navy text-white" : "bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {role === "all" ? "All" : `${role}s`} ({count})
              </button>
            );
          })}
        </div>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
        >
          <option value="all">All statuses</option>
          <option value="Active">Active</option>
          <option value="Logged out">Logged out</option>
          <option value="Expired">Expired</option>
        </select>
        <label className="relative flex min-w-[200px] flex-1 items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, phone, device or location"
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400"
          />
        </label>
        {filtersActive && (
          <button
            type="button"
            onClick={() => { setRoleFilter("all"); setStatusFilter("all"); setQuery(""); }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
          >
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        )}
        <span className="ml-auto text-xs text-slate-500">Showing {filteredRows.length} of {rows.length}</span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-400">Loading device sessions…</p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400">No app login sessions yet.</p>
        ) : filteredRows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400">No device sessions match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-normal">Account</th>
                  <th className="px-4 py-3 font-normal">Role</th>
                  <th className="px-4 py-3 font-normal">Device</th>
                  <th className="px-4 py-3 font-normal">Location</th>
                  <th className="px-4 py-3 font-normal">Login time</th>
                  <th className="px-4 py-3 font-normal">Last active</th>
                  <th className="px-4 py-3 font-normal">Status</th>
                  <th className="px-4 py-3 text-right font-normal">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="align-top text-slate-700">
                    <td className="px-4 py-3">
                      <p className="font-normal text-navy">{row.name}</p>
                      <p className="mt-0.5 text-slate-400">{row.phone}</p>
                    </td>
                    <td className="px-4 py-3">{row.role}</td>
                    <td className="px-4 py-3">
                      <p className="flex items-center gap-1.5 text-slate-700"><Monitor className="h-3.5 w-3.5 text-slate-400" /> {row.deviceName}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-slate-400">{row.deviceId}</p>
                    </td>
                    <td className="px-4 py-3">{row.location}</td>
                    <td className="px-4 py-3">{row.loginAt}</td>
                    <td className="px-4 py-3">{row.lastSeenAt}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-1 text-[11px] font-normal ${
                        row.active ? "bg-emerald-50 text-emerald-700" : row.status === "Logged out" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700"
                      }`}>
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.active ? (
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => void revoke(row)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-normal text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          <LogOut className="h-3 w-3" /> {busyId === row.id ? "Logging out…" : "Log out"}
                        </button>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
