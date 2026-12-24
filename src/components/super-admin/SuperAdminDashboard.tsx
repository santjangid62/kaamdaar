"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Banknote,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  FileBarChart,
  Headphones,
  MapPin,
  Printer,
  RefreshCw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Star,
  UserCheck,
  UserX,
  Users,
  Wallet,
} from "lucide-react";

type CustomerRow = {
  id: string;
  name: string;
  phone: string;
  status: string;
  bookings: number;
  joined: number;
};

type DashboardData = {
  generatedAt: number;
  metrics: {
    customers: number; providers: number; onlineProviders: number; bookings: number;
    completed: number; cancelled: number; revenue: number; commission: number;
    live: number; activeAdmins: number; suspended: number; completionRate: number; cancellationRate: number;
  };
  suspendedAccounts: { id: string; name: string; phone: string; reason: string; cancellations: number; suspendedAt: number; suspendedUntil: number; unsuspendRequestedAt: number }[];
  queues: { pendingKyc: number; pendingPayments: number; pendingComplaints: number; pendingPayouts: number };
  charts: {
    daily: { day: string; total: number; completed: number; cancelled: number; revenue: number }[];
    services: { name: string; bookings: number; revenue: number }[];
    cities: { city: string; count: number }[];
  };
  recentBookings: Record<string, unknown>[];
  recentActivity: Record<string, unknown>[];
  counts: Record<string, number>;
  customers: CustomerRow[];
};

const money = (v: number) => "₹" + Math.round(v).toLocaleString("en-IN");
const num = (v: number) => v.toLocaleString("en-IN");
const dateFmt = (ts: number) => (ts ? new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");

const SHORTCUTS: { title: string; items: [string, string, typeof Users][] }[] = [
  {
    title: "Business Operations",
    items: [
      ["Bookings", "/admin/all-bookings", ClipboardList],
      ["Live Operations", "/admin/live-bookings", Activity],
      ["Online Providers", "/admin/live-locations", MapPin],
      ["Services Catalogue", "/admin/services", BookOpen],
      ["Pricing & Commission", "/admin/pricing-commission", Banknote],
    ],
  },
  {
    title: "Users & Trust",
    items: [
      ["Customers", "/admin/customers", Users],
      ["Suspended Accounts", "/admin/suspended-accounts", UserX],
      ["Service Providers", "/admin/service-providers", BriefcaseBusiness],
      ["KYC Queue", "/admin/kyc-queue", ShieldCheck],
      ["Reviews & Ratings", "/admin/reviews", Star],
      ["Complaints", "/admin/customer-complaints", Headphones],
    ],
  },
  {
    title: "Finance & Reports",
    items: [
      ["Payments", "/admin/payments", Wallet],
      ["Provider Payouts", "/admin/provider-payouts", Banknote],
      ["Commission & Revenue", "/admin/commission-revenue", FileBarChart],
      ["Reports", "/admin/reports", FileBarChart],
      ["GST Reports", "/admin/gst-reports", FileBarChart],
      ["Activity Log", "/admin/activity-log", Activity],
    ],
  },
  {
    title: "Platform Control",
    items: [
      ["Admin Users", "/super-admin/admins", Users],
      ["Service Areas", "/super-admin/service-areas", MapPin],
      ["Notifications", "/admin/notifications", Bell],
      ["System Settings", "/admin/system-settings", Settings],
    ],
  },
];

function Metric({ label, value, sub, icon: Icon, tone = "blue" }: { label: string; value: string; sub: string; icon: typeof Users; tone?: string }) {
  const tones: Record<string, string> = {
    blue: "from-blue-500 to-blue-700",
    green: "from-emerald-500 to-green-700",
    orange: "from-orange-500 to-amber-600",
    purple: "from-violet-500 to-purple-700",
    red: "from-rose-500 to-red-700",
    gold: "from-amber-500 to-orange-600",
  };
  return (
    <div className="card group p-4 transition hover:-translate-y-0.5 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-normal text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-normal tracking-tight text-navy">{value}</p>
          <p className="mt-1 text-[11px] text-slate-500">{sub}</p>
        </div>
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${tones[tone] ?? tones.blue} text-white shadow-md`}>
          <Icon size={19} />
        </span>
      </div>
    </div>
  );
}

function Panel({ title, subtitle, children, action }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="card min-w-0 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-normal tracking-tight text-navy">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[11px] text-slate-400">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const STATUS_STYLE: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700",
  suspended: "bg-amber-50 text-amber-700",
  blocked: "bg-rose-50 text-rose-700",
};

export default function SuperAdminDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState("30");
  const [query, setQuery] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [userFilter, setUserFilter] = useState<"all" | "active" | "suspended" | "blocked">("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch("/api/super-admin/overview", { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 401 ? "Session expired. Please sign in again." : "Could not load platform overview.");
      setData(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function changeStatus(customer: CustomerRow, status: "active" | "suspended" | "blocked") {
    const actionWord = status === "active" ? "Activate" : status === "suspended" ? "Suspend" : "Block";
    const extra = status === "suspended" ? " for 15 days" : "";
    if (!window.confirm(`${actionWord} ${customer.name}${extra}?`)) return;
    setBusyId(customer.id);
    setNotice("");
    setError("");
    try {
      const r = await fetch(`/api/super-admin/customers/${encodeURIComponent(customer.id)}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(d.error || `Could not ${actionWord.toLowerCase()} customer`);
      setNotice(`${customer.name} is now ${status}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update customer");
    } finally {
      setBusyId(null);
    }
  }

  async function unsuspendCustomer(id: string, name: string) {
    await changeStatus({ id, name, phone: "", status: "suspended", bookings: 0, joined: 0 }, "active");
  }

  const daily = useMemo(() => data?.charts.daily.slice(-Number(range)) ?? [], [data, range]);

  const exportReport = () => {
    if (!data) return;
    const rows: string[][] = [["Section", "Metric", "Value"]];
    for (const [k, v] of Object.entries(data.metrics)) rows.push(["Platform KPIs", k, String(v)]);
    for (const [k, v] of Object.entries(data.queues)) rows.push(["Pending queues", k, String(v)]);
    for (const [k, v] of Object.entries(data.counts)) rows.push(["Collection totals", k, String(v)]);
    for (const c of data.customers) rows.push(["Customer", `${c.name} (${c.phone})`, `${c.status} · ${c.bookings} bookings`]);
    const csv = rows.map((row) => row.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "kaamdaar-super-admin-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const share = async () => {
    const url = window.location.href;
    const text = `Kaamdaar Super Admin Report\nCustomers: ${num(data?.metrics.customers ?? 0)}\nProviders: ${num(data?.metrics.providers ?? 0)}\nBookings: ${num(data?.metrics.bookings ?? 0)}\nRevenue: ${money(data?.metrics.revenue ?? 0)}\nReport: ${url}`;
    if (navigator.share) {
      try { await navigator.share({ title: "Kaamdaar Platform Report", text, url }); } catch { /* cancelled */ }
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      alert("Report summary and link copied.");
    }
  };

  const m = data?.metrics;
  const max = Math.max(1, ...daily.map((x) => x.total));
  const filteredBookings = (data?.recentBookings ?? []).filter((x) => JSON.stringify(x).toLowerCase().includes(query.toLowerCase()));

  const userCounts = useMemo(() => {
    const list = data?.customers ?? [];
    return {
      all: list.length,
      active: list.filter((c) => c.status === "active").length,
      suspended: list.filter((c) => c.status === "suspended").length,
      blocked: list.filter((c) => c.status === "blocked").length,
    };
  }, [data]);

  const filteredCustomers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return (data?.customers ?? []).filter((c) => {
      if (userFilter !== "all" && c.status !== userFilter) return false;
      if (!q) return true;
      return `${c.name} ${c.phone}`.toLowerCase().includes(q);
    }).slice(0, 12);
  }, [data, userFilter, userQuery]);

  return (
    <div className="space-y-5">
      <header className="relative overflow-hidden rounded-3xl border border-blue-100 bg-gradient-to-br from-white via-blue-50/60 to-white p-6 shadow-[var(--shadow-card)] sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-flame/15 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-normal uppercase tracking-wider text-orange-600">
              <ShieldCheck size={15} /> Global control centre
            </div>
            <h1 className="text-2xl font-normal tracking-tight text-navy sm:text-3xl">Super Admin Dashboard</h1>
            <p className="mt-1 text-sm text-slate-500">
              Complete overview and control of Kaamdaar — manage admins, users, bookings, finance and reports from one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-600 transition hover:bg-slate-50">
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <button onClick={exportReport} disabled={!data} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-normal text-white transition hover:bg-blue-700 disabled:opacity-50">
              <Download size={14} /> Export CSV
            </button>
            <button onClick={() => void share()} disabled={!data} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-600 transition hover:bg-slate-50">
              <Share2 size={14} /> Share
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-600 transition hover:bg-slate-50">
              <Printer size={14} /> Print
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 shadow-[var(--shadow-card)]">
          {error} <Link href="/super-admin/login" className="font-normal underline">Super Admin sign in</Link>
        </div>
      )}
      {notice && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}
      {loading && !data && <div className="card p-10 text-center text-sm text-slate-500">Loading live platform data…</div>}

      {data && m && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            <Metric label="Total Customers" value={num(m.customers)} sub="Registered customer accounts" icon={Users} />
            <Metric label="Total Providers" value={num(m.providers)} sub={`${num(m.onlineProviders)} currently online`} icon={BriefcaseBusiness} tone="green" />
            <Metric label="Total Bookings" value={num(m.bookings)} sub={`${num(m.live)} live / in progress`} icon={CalendarDays} tone="orange" />
            <Metric label="Completed Bookings" value={num(m.completed)} sub={`${m.completionRate}% completion rate`} icon={CheckCircle2} tone="purple" />
            <Metric label="Cancelled Bookings" value={num(m.cancelled)} sub={`${m.cancellationRate}% cancellation rate`} icon={AlertTriangle} tone="red" />
            <Metric label="Gross Service Revenue" value={money(m.revenue)} sub={`Commission ${money(m.commission)}`} icon={Banknote} tone="gold" />
          </div>

          <div className="grid gap-4 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <Panel
                title="Bookings & Revenue Trend"
                subtitle="Daily bookings created, completed and cancelled"
                action={
                  <select value={range} onChange={(e) => setRange(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs transition focus:border-blue-300 focus:ring-2 focus:ring-blue-50">
                    <option value="7">Last 7 days</option>
                    <option value="14">Last 14 days</option>
                    <option value="30">Last 30 days</option>
                  </select>
                }
              >
                <div className="flex items-center gap-4 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-blue-500" />Bookings</span>
                  <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" />Completed</span>
                  <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-rose-500" />Cancelled</span>
                </div>
                <div className="mt-4 flex h-48 items-end gap-1 border-b border-slate-100 pb-1">
                  {daily.map((d) => (
                    <div key={d.day} title={`${d.day}: ${d.total} bookings · ${d.completed} completed · ${d.cancelled} cancelled · ${money(d.revenue)}`} className="group flex h-full min-w-0 flex-1 items-end justify-center gap-[2px]">
                      <div className="w-full max-w-3 rounded-t bg-blue-500 transition group-hover:bg-blue-600" style={{ height: `${Math.max(2, (d.total / max) * 100)}%` }} />
                      <div className="w-full max-w-3 rounded-t bg-emerald-500 transition group-hover:bg-emerald-600" style={{ height: `${Math.max(1, (d.completed / max) * 100)}%` }} />
                      <div className="w-full max-w-3 rounded-t bg-rose-400 transition group-hover:bg-rose-500" style={{ height: `${Math.max(1, (d.cancelled / max) * 100)}%` }} />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-[10px] text-slate-400">
                  <span>{daily[0]?.day ?? "—"}</span>
                  <span>{daily[Math.floor(daily.length / 2)]?.day ?? "—"}</span>
                  <span>{daily.at(-1)?.day ?? "—"}</span>
                </div>
              </Panel>
            </div>

            <div className="xl:col-span-5">
              <Panel title="Pending Action Centre" subtitle="Queues that need a decision">
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ["KYC pending", data.queues.pendingKyc, "/admin/kyc-queue", ShieldCheck],
                    ["Payment checks", data.queues.pendingPayments, "/admin/payment-confirmations", Wallet],
                    ["Open complaints", data.queues.pendingComplaints, "/admin/customer-complaints", Headphones],
                    ["Payouts pending", data.queues.pendingPayouts, "/admin/provider-payouts", Banknote],
                  ] as [string, number, string, typeof Users][]).map(([label, value, href, Icon]) => (
                    <Link key={label} href={href} className="rounded-xl border border-slate-100 p-3 transition hover:-translate-y-0.5 hover:border-blue-200 hover:bg-blue-50/40 hover:shadow-sm">
                      <div className="flex items-center justify-between"><span className="text-xs text-slate-500">{label}</span><Icon size={15} className="text-slate-400" /></div>
                      <p className="mt-2 text-2xl font-normal text-navy">{num(value)}</p>
                      <span className="text-[10px] font-normal text-blue-600">Review queue →</span>
                    </Link>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-[11px]">
                  <Link href="/admin/reports" className="rounded-full border border-slate-200 px-3 py-1 text-slate-600 transition hover:border-blue-200 hover:text-blue-700">All reports</Link>
                  <Link href="/admin/insights" className="rounded-full border border-slate-200 px-3 py-1 text-slate-600 transition hover:border-blue-200 hover:text-blue-700">Insights</Link>
                  <Link href="/admin/activity-log" className="rounded-full border border-slate-200 px-3 py-1 text-slate-600 transition hover:border-blue-200 hover:text-blue-700">Activity log</Link>
                  <Link href="/super-admin/admins" className="rounded-full border border-slate-200 px-3 py-1 text-slate-600 transition hover:border-blue-200 hover:text-blue-700">Manage admins</Link>
                </div>
              </Panel>
            </div>
          </div>

          {/* ---- complete user management ---- */}
          <Panel
            title={`User Management (${num(userCounts.all)})`}
            subtitle="Activate, suspend or block any customer account. Full profile editing is available in Customers."
            action={
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 transition focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-50">
                  <Search size={13} className="text-slate-400" />
                  <input value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="Search name or phone…" className="w-36 bg-transparent text-xs outline-none placeholder:text-slate-400 sm:w-44" />
                </label>
                <Link href="/admin/customers" className="text-xs font-normal text-blue-600 hover:underline">Open all customers</Link>
              </div>
            }
          >
            <div className="mb-3 flex flex-wrap gap-2">
              {([["all", "All", userCounts.all], ["active", "Active", userCounts.active], ["suspended", "Suspended", userCounts.suspended], ["blocked", "Blocked", userCounts.blocked]] as const).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setUserFilter(key)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-normal transition ${userFilter === key ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                >
                  {label} · {num(count)}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400">
                    <th className="pb-2 font-normal">Customer</th>
                    <th className="pb-2 font-normal">Phone</th>
                    <th className="pb-2 font-normal">Joined</th>
                    <th className="pb-2 font-normal">Bookings</th>
                    <th className="pb-2 font-normal">Status</th>
                    <th className="pb-2 text-right font-normal">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((c) => {
                    const busy = busyId === c.id;
                    return (
                      <tr key={c.id} className="border-b border-slate-50 transition hover:bg-slate-50/70">
                        <td className="py-2.5 pr-2 font-normal text-navy">{c.name}</td>
                        <td className="py-2.5 pr-2 text-slate-600">{c.phone || "—"}</td>
                        <td className="py-2.5 pr-2 text-slate-500">{dateFmt(c.joined)}</td>
                        <td className="py-2.5 pr-2 text-slate-600">{num(c.bookings)}</td>
                        <td className="py-2.5 pr-2">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-normal capitalize ${STATUS_STYLE[c.status] ?? "bg-slate-100 text-slate-600"}`}>{c.status}</span>
                        </td>
                        <td className="py-2.5">
                          <div className="flex justify-end gap-1.5">
                            {c.status !== "active" && (
                              <button type="button" disabled={busy} onClick={() => void changeStatus(c, "active")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-normal text-white transition hover:bg-emerald-700 disabled:opacity-50">
                                <UserCheck size={12} /> Activate
                              </button>
                            )}
                            {c.status !== "suspended" && (
                              <button type="button" disabled={busy} onClick={() => void changeStatus(c, "suspended")} className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-normal text-amber-700 transition hover:bg-amber-100 disabled:opacity-50">
                                Suspend
                              </button>
                            )}
                            {c.status !== "blocked" && (
                              <button type="button" disabled={busy} onClick={() => void changeStatus(c, "blocked")} className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-normal text-rose-700 transition hover:bg-rose-100 disabled:opacity-50">
                                Block
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filteredCustomers.length === 0 && <p className="py-6 text-center text-slate-400">No customers match this filter.</p>}
            </div>
          </Panel>

          <div className="grid gap-4 xl:grid-cols-12">
            <div className="xl:col-span-4">
              <Panel title="Top Services by Bookings">
                <div className="space-y-3">
                  {data.charts.services.map((s, i) => (
                    <div key={s.name}>
                      <div className="mb-1 flex justify-between gap-2 text-xs">
                        <span className="truncate text-slate-600">{i + 1}. {s.name}</span>
                        <span className="font-normal text-navy">{num(s.bookings)}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-blue-700 transition-all" style={{ width: `${(s.bookings / Math.max(1, data.charts.services[0]?.bookings ?? 1)) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                  {!data.charts.services.length && <p className="text-sm text-slate-400">No booking data yet.</p>}
                </div>
              </Panel>
            </div>
            <div className="xl:col-span-4">
              <Panel title="Bookings by Location">
                <div className="space-y-3">
                  {data.charts.cities.map((c) => (
                    <div key={c.city} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 text-slate-600"><MapPin size={13} />{c.city}</span>
                      <span className="font-normal text-navy">{num(c.count)}</span>
                    </div>
                  ))}
                  {!data.charts.cities.length && <p className="text-sm text-slate-400">No location data yet.</p>}
                </div>
              </Panel>
            </div>
            <div className="xl:col-span-4">
              <Panel title="Platform Health & Data">
                <div className="space-y-2">
                  {Object.entries(data.counts).map(([name, count]) => (
                    <div key={name} className="flex items-center justify-between border-b border-slate-50 pb-1.5 text-xs">
                      <span className="capitalize text-slate-500">{name.replace(/([A-Z])/g, " $1")}</span>
                      <span className="font-normal text-navy">{num(count)}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
          </div>

          <Panel
            title={`Suspended Accounts (${num(data.suspendedAccounts.length)})`}
            subtitle="Temporary 15-day suspensions; unsuspend when the review is complete."
            action={<Link href="/admin/suspended-accounts" className="text-xs font-normal text-blue-600 hover:underline">Open in Admin</Link>}
          >
            {data.suspendedAccounts.length === 0 ? (
              <p className="text-sm text-slate-400">No customer account is suspended right now.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-400">
                      <th className="pb-2 font-normal">Customer</th>
                      <th className="pb-2 font-normal">Phone</th>
                      <th className="pb-2 font-normal">Reason</th>
                      <th className="pb-2 font-normal">Cancellations</th>
                      <th className="pb-2 font-normal">Suspended until</th>
                      <th className="pb-2 font-normal">Request</th>
                      <th className="pb-2 font-normal"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.suspendedAccounts.map((a) => (
                      <tr key={a.id} className="border-b border-slate-50">
                        <td className="py-2 font-normal text-navy">{a.name}</td>
                        <td>{a.phone || "—"}</td>
                        <td>{a.reason}</td>
                        <td>{num(a.cancellations)}</td>
                        <td>{dateFmt(a.suspendedUntil)}</td>
                        <td>{a.unsuspendRequestedAt ? <span className="rounded-full bg-amber-50 px-2 py-0.5 font-normal text-amber-700">Requested</span> : "—"}</td>
                        <td className="py-2 text-right">
                          <button type="button" disabled={busyId === a.id} onClick={() => void unsuspendCustomer(a.id, a.name)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-normal text-white transition hover:bg-emerald-700 disabled:opacity-50">
                            {busyId === a.id ? "Unsuspending…" : "Unsuspend"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Business Management Shortcuts" subtitle="Every area of the platform in one click">
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
              {SHORTCUTS.map((group) => (
                <div key={group.title}>
                  <p className="mb-2 text-[10px] font-normal uppercase tracking-[0.14em] text-slate-400">{group.title}</p>
                  <div className="space-y-1.5">
                    {group.items.map(([label, href, Icon]) => (
                      <Link key={href} href={href} className="group flex items-center gap-2.5 rounded-xl border border-slate-100 px-3 py-2 text-xs font-normal text-slate-700 transition hover:-translate-y-0.5 hover:border-blue-200 hover:bg-blue-50 hover:shadow-sm">
                        <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-blue-600 transition group-hover:bg-blue-600 group-hover:text-white"><Icon size={14} /></span>
                        {label}
                        <span className="ml-auto text-slate-300 transition group-hover:text-blue-600">↗</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title="Recent Bookings"
            action={
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 transition focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-50">
                  <Search size={12} />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search bookings…" className="w-28 text-xs outline-none" />
                </label>
                <Link href="/admin/all-bookings" className="text-xs font-normal text-blue-600 hover:underline">View all</Link>
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400">
                    <th className="pb-2 font-normal">Booking ID</th>
                    <th className="pb-2 font-normal">Customer</th>
                    <th className="pb-2 font-normal">Service</th>
                    <th className="pb-2 font-normal">Provider</th>
                    <th className="pb-2 font-normal">Amount</th>
                    <th className="pb-2 font-normal">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBookings.map((b, i) => (
                    <tr key={String(b.id ?? i)} className="border-b border-slate-50 transition hover:bg-slate-50/70">
                      <td className="py-2 font-normal text-blue-700">{String(b.id ?? "—")}</td>
                      <td>{String(b.userId ?? b.customer ?? "—")}</td>
                      <td>{String(b.serviceName ?? "—")}</td>
                      <td>{String(b.providerName ?? "—")}</td>
                      <td>{money(Number(b.amount ?? 0))}</td>
                      <td><span className="rounded-full bg-slate-100 px-2 py-1">{String(b.status ?? "—")}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filteredBookings.length && <p className="py-6 text-center text-slate-400">No matching bookings.</p>}
            </div>
          </Panel>

          <Panel
            title="Recent Audit Activity"
            action={<Link href="/admin/activity-log" className="text-xs font-normal text-blue-600 hover:underline">Full activity log</Link>}
          >
            <div className="space-y-2">
              {data.recentActivity.map((a, i) => (
                <div key={String(a.id ?? i)} className="flex items-start gap-3 border-b border-slate-50 pb-2">
                  <span className="mt-1 h-2 w-2 rounded-full bg-blue-500" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-normal text-slate-700">{String(a.title ?? a.action ?? "System activity")}</p>
                    <p className="text-[11px] text-slate-500">{String(a.description ?? "")} · {String(a.actor ?? "system")}</p>
                  </div>
                  <span className="text-[10px] text-slate-400">{a.at ? new Date(Number(a.at)).toLocaleString("en-IN") : "—"}</span>
                </div>
              ))}
              {!data.recentActivity.length && <p className="text-sm text-slate-400">No audit events recorded yet.</p>}
            </div>
          </Panel>

          <p className="text-right text-[10px] text-slate-400">
            Live database snapshot · Updated {new Date(data.generatedAt).toLocaleString("en-IN")} · Active admin accounts: {num(m.activeAdmins)}
          </p>
        </>
      )}
      <style jsx global>{`@media print{body{background:#fff!important}.no-print,button{display:none!important}main{padding:0!important}.rounded-xl,.rounded-2xl{break-inside:avoid;box-shadow:none!important}}`}</style>
    </div>
  );
}
