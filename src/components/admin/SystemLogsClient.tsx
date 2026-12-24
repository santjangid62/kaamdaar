"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Download, RefreshCw, RotateCcw, Search, ShieldCheck, type LucideIcon } from "lucide-react";

type LogRow = {
  id: string; at: number; actor: string; action: string; module: string;
  title: string; description: string; reference: string; severity: "info" | "success" | "warning" | "danger";
};
type Payload = { rows: LogRow[]; counts: { total: number; bookings: number; customers: number; providers: number; finance: number; warnings: number }; generatedAt: number };

const actorLabel: Record<string, string> = { customer: "Customer", provider: "Provider", admin: "Admin", system: "System", super_admin: "Super Admin" };
const severityClass: Record<string, string> = {
  info: "bg-blue-50 text-blue-700", success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-700", danger: "bg-red-50 text-red-700",
};
const FINANCE_MODULES = ["Wallet", "Payouts", "Provider Payments"];

// Local midnight and relative cutoffs, computed from a timestamp so the render
// stays pure.
function startOfLocalDay(ts: number): number {
  const day = new Date(ts);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}
function endOfLocalDay(ts: number): number {
  const day = new Date(ts);
  day.setHours(23, 59, 59, 999);
  return day.getTime();
}
function parseDateInput(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 0;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

export default function SystemLogsClient() {
  const [data, setData] = useState<Payload | null>(null);
  // Starts at 0 so the prerender stays stable; load() fills it in.
  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [module, setModule] = useState("all");
  const [actor, setActor] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [action, setAction] = useState("all");
  const [range, setRange] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");

  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/logs?limit=1000", { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 ? "Admin session expired. Please sign in again." : "Could not load system logs.");
      setData(await response.json() as Payload);
      setNow(Date.now());
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load logs."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    // First load after mount; state updates must not run inside the effect body.
    const kickoff = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 30000);
    return () => { window.clearTimeout(kickoff); window.clearInterval(timer); };
  }, []);

  const rows = data?.rows ?? [];
  const moduleOptions = useMemo(() => Array.from(new Set(rows.map((row) => row.module).filter(Boolean))).sort(), [rows]);
  const actorOptions = useMemo(() => Array.from(new Set(rows.map((row) => row.actor).filter(Boolean))).sort(), [rows]);
  const actionOptions = useMemo(() => Array.from(new Set(rows.map((row) => row.action).filter(Boolean))).sort(), [rows]);

  const filtered = useMemo(() => {
    const base = range === "today" ? startOfLocalDay(now) : range === "7d" ? now - 7 * 86400000 : range === "30d" ? now - 30 * 86400000 : 0;
    const customFrom = range === "custom" ? parseDateInput(fromDate) : 0;
    const customTo = range === "custom" && toDate ? endOfLocalDay(parseDateInput(toDate)) : 0;
    const q = query.trim().toLowerCase();
    const list = rows.filter((row) => {
      if (range === "custom") {
        if (customFrom && row.at < customFrom) return false;
        if (customTo && row.at > customTo) return false;
      } else if (base && row.at < base) return false;
      if (module === "finance") {
        if (!FINANCE_MODULES.includes(row.module)) return false;
      } else if (module !== "all" && row.module !== module) return false;
      if (actor !== "all" && row.actor !== actor) return false;
      if (severity === "alerts") {
        if (!["warning", "danger"].includes(row.severity)) return false;
      } else if (severity !== "all" && row.severity !== severity) return false;
      if (action !== "all" && row.action !== action) return false;
      if (q && ![row.title, row.description, row.reference, row.module, row.action, row.actor].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
    return sort === "oldest" ? [...list].reverse() : list;
  }, [rows, query, module, actor, severity, action, range, fromDate, toDate, sort, now]);

  const activeFilters = [
    query.trim() ? `Search: "${query.trim()}"` : "",
    module !== "all" ? `Module: ${module === "finance" ? "Finance" : module}` : "",
    actor !== "all" ? `Actor: ${actorLabel[actor] ?? actor}` : "",
    severity !== "all" ? `Severity: ${severity === "alerts" ? "Alerts" : severity}` : "",
    action !== "all" ? `Action: ${action}` : "",
    range !== "all" ? `Time: ${range === "custom" ? `${fromDate || "start"} → ${toDate || "now"}` : range === "today" ? "Today" : range === "7d" ? "Last 7 days" : "Last 30 days"}` : "",
  ].filter(Boolean);

  function clearFilters() {
    setQuery(""); setModule("all"); setActor("all"); setSeverity("all"); setAction("all");
    setRange("all"); setFromDate(""); setToDate(""); setSort("newest");
  }

  function exportCsv() {
    const columns = ["at", "actor", "module", "action", "title", "description", "reference", "severity"];
    const csv = [columns.join(","), ...filtered.map(row => columns.map(key => {
      const value = key === "at" ? new Date(row.at).toISOString() : String(row[key as keyof LogRow] ?? "");
      return '"' + value.replaceAll('"', '""') + '"';
    }).join(","))].join("\\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "kaamdaar-system-logs.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  const stats = data?.counts ?? { total: 0, bookings: 0, customers: 0, providers: 0, finance: 0, warnings: 0 };
  const statCards: Array<{ label: string; value: number; icon: LucideIcon; tone: string; active: boolean; onClick: () => void }> = [
    { label: "All events", value: stats.total, icon: Activity, tone: "text-blue-700 bg-blue-50", active: module === "all" && severity !== "alerts", onClick: () => { setModule("all"); setSeverity("all"); } },
    { label: "Booking events", value: stats.bookings, icon: Activity, tone: "text-indigo-700 bg-indigo-50", active: module === "Bookings", onClick: () => { setModule("Bookings"); setSeverity("all"); } },
    { label: "Customer activity", value: stats.customers, icon: ShieldCheck, tone: "text-cyan-700 bg-cyan-50", active: module === "Customers", onClick: () => { setModule("Customers"); setSeverity("all"); } },
    { label: "Provider activity", value: stats.providers, icon: ShieldCheck, tone: "text-emerald-700 bg-emerald-50", active: module === "Providers", onClick: () => { setModule("Providers"); setSeverity("all"); } },
    { label: "Finance events", value: stats.finance, icon: Activity, tone: "text-violet-700 bg-violet-50", active: module === "finance", onClick: () => { setModule("finance"); setSeverity("all"); } },
    { label: "Alerts / warnings", value: stats.warnings, icon: AlertTriangle, tone: "text-amber-700 bg-amber-50", active: severity === "alerts", onClick: () => { setSeverity("alerts"); setModule("all"); } },
  ];

  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2"><span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-700"><Activity className="h-5 w-5" /></span><div><h1 className="text-2xl font-normal tracking-tight text-navy">System Logs</h1><p className="mt-0.5 text-sm text-slate-500">Central activity dashboard across bookings, users, providers, notifications and finance. Available to Admin and Super Admin.</p></div></div></div>
      <div className="flex gap-2">
        <button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-700 hover:bg-slate-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button>
        <button onClick={exportCsv} disabled={!filtered.length} className="inline-flex items-center gap-2 rounded-xl bg-navy px-3 py-2 text-sm font-normal text-white disabled:opacity-40"><Download className="h-4 w-4" /> Export CSV</button>
      </div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      {statCards.map(({ label, value, icon: Icon, tone, active, onClick }) => <button key={label} type="button" onClick={onClick} className={`rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${active ? "border-orange-400 ring-2 ring-orange-100" : "border-slate-200"}`}><div className="flex items-center justify-between"><span className="text-xs font-normal text-slate-500">{label}</span><span className={`grid h-8 w-8 place-items-center rounded-lg ${tone}`}><Icon className="h-4 w-4" /></span></div><p className="mt-2 text-2xl font-normal text-navy">{value.toLocaleString("en-IN")}</p></button>)}
    </div>
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 md:col-span-2 xl:col-span-1"><Search className="h-4 w-4 text-slate-400" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search activity, ID, reference, module..." className="w-full text-sm outline-none" /></label>
        <select value={module} onChange={e => setModule(e.target.value)} aria-label="Filter by module" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="all">All modules</option><option value="finance">Finance (Wallet, Payouts, Payments)</option>{moduleOptions.map(x => <option key={x} value={x}>{x}</option>)}</select>
        <select value={actor} onChange={e => setActor(e.target.value)} aria-label="Filter by actor" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="all">All actors</option>{actorOptions.map(x => <option key={x} value={x}>{actorLabel[x] ?? x}</option>)}</select>
        <select value={action} onChange={e => setAction(e.target.value)} aria-label="Filter by action" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="all">All actions</option>{actionOptions.map(x => <option key={x} value={x}>{x}</option>)}</select>
        <select value={severity} onChange={e => setSeverity(e.target.value)} aria-label="Filter by severity" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="all">All severities</option><option value="alerts">Alerts / warnings</option><option value="info">Info</option><option value="success">Success</option><option value="warning">Warning</option><option value="danger">Danger</option></select>
        <select value={range} onChange={e => setRange(e.target.value)} aria-label="Filter by date range" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="all">All time</option><option value="today">Today</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="custom">Custom dates</option></select>
        {range === "custom" && <>
          <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} aria-label="From date" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
          <input type="date" value={toDate} onChange={e => setToDate(e.target.value)} aria-label="To date" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
        </>}
        <select value={sort} onChange={e => setSort(e.target.value as "newest" | "oldest")} aria-label="Sort order" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>
      </div>
      {activeFilters.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">
        {activeFilters.map(label => <span key={label} className="rounded-full bg-orange-50 px-2.5 py-1 text-[11px] text-orange-700 ring-1 ring-orange-200">{label}</span>)}
        <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"><RotateCcw className="h-3 w-3" /> Clear filters</button>
      </div>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{filtered.length.toLocaleString("en-IN")} matching events · {sort === "newest" ? "newest first" : "oldest first"}</span><span>Auto-refresh: 30 sec</span></div>
    </div>
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-normal text-navy">Activity timeline</h2><p className="text-xs text-slate-500">Read-only audit view · timestamps shown in local time</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-normal text-slate-600">Latest 1,000</span></div>
      {error ? <div className="p-8 text-center text-sm text-red-600">{error}</div> : loading && !data ? <div className="p-8 text-center text-sm text-slate-500">Loading logs…</div> : filtered.length === 0 ? <div className="p-10 text-center text-sm text-slate-500">No activity matches these filters.</div> :
        <div className="divide-y divide-slate-100">{filtered.map(row => <div key={row.id} className="grid gap-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_150px_150px] md:items-center">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-normal uppercase ${severityClass[row.severity] ?? severityClass.info}`}>{row.action}</span><span className="text-sm font-normal text-navy">{row.title}</span><span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-normal text-slate-600">{row.module}</span></div><p className="mt-1 truncate text-xs text-slate-500">{row.description || "—"} {row.reference ? `· Ref: ${row.reference}` : ""}</p></div>
          <div className="text-xs font-normal text-slate-600">{actorLabel[row.actor] ?? row.actor}</div>
          <time className="text-xs text-slate-500 md:text-right">{new Date(row.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>
        </div>)}</div>}
    </div>
    <p className="text-xs text-slate-400">Data is compiled from server-recorded booking events and timestamps available in existing system records. Historical actions that were never recorded cannot be reconstructed.</p>
  </div>;
}
