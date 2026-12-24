"use client";

/**
 * Admin live-tracking + audit widgets.
 *
 * The map reuses the same Leaflet map the customer tracking screen uses, so the
 * Admin sees exactly what the customer sees: the Pro's last reported GPS point
 * and the customer's address pin. Freshness is shown explicitly ("12 s ago")
 * because a stale ping must never look like live movement.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Navigation, RadioTower, RotateCcw, ScrollText, Search, Satellite } from "lucide-react";
import DispatchMap from "../DispatchMap";
import type { ActivityRow, TrackingRow } from "../../lib/admin/types";

const ACTOR_STYLE: Record<string, string> = {
  customer: "bg-blue-50 text-blue-700",
  provider: "bg-emerald-50 text-emerald-700",
  admin: "bg-violet-50 text-violet-700",
  system: "bg-slate-100 text-slate-600",
};

function Dot({ tone }: { tone: string }) {
  const map: Record<string, string> = {
    green: "bg-emerald-500",
    sky: "bg-sky-500",
    orange: "bg-orange-500",
    blue: "bg-blue-500",
    red: "bg-red-500",
    grey: "bg-slate-400",
  };
  return <span className={`h-2 w-2 shrink-0 rounded-full ${map[tone] ?? map.grey}`} />;
}

/* ── live Pro tracking map ──────────────────────────────────────── */
export function LiveTrackMap({ row }: { row: TrackingRow | null }) {
  if (!row || !row.point || !row.destination) {
    return (
      <div className="grid h-[300px] place-items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 text-center">
        <div className="max-w-xs px-4">
          <Satellite className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-normal text-slate-500">
            No Pro is sending GPS right now.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            The map fills in the moment a Pro accepts a job and the Provider app reports its
            position.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <DispatchMap
        key={row.bookingId}
        className="h-[300px] w-full overflow-hidden rounded-2xl"
        center={row.point}
        user={row.destination}
        providers={[
          {
            id: row.providerId || "pro",
            point: row.point,
            rating: 0,
            name: row.provider,
            moving: row.status === "On the Way",
          },
        ]}
        radiusKm={0.6}
      />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1 font-normal text-emerald-600">
          <RadioTower className="h-3 w-3" /> {row.provider}
        </span>
        <span>{row.area}</span>
        <span>
          {row.distanceKm != null ? `${row.distanceKm} km to the customer` : "distance unknown"}
        </span>
        <span>· position {row.pingAge}</span>
      </p>
    </div>
  );
}

/* ── who is where, right now ────────────────────────────────────── */
export function TrackingTable({ rows }: { rows: TrackingRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-[12.5px]">
        <thead>
          <tr className="border-b border-slate-100 text-left text-[10px] uppercase tracking-wide text-slate-400">
            <th className="pb-2 font-normal">Pro</th>
            <th className="pb-2 font-normal">Service / Customer</th>
            <th className="pb-2 font-normal">Status</th>
            <th className="pb-2 text-right font-normal">To go</th>
            <th className="pb-2 text-right font-normal">Last ping</th>
            <th className="pb-2 font-normal">Stage</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.bookingId}>
              <td className="py-2">
                <span className="flex items-center gap-2 font-normal text-navy">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-orange-50 text-[9px] font-normal text-orange-600">
                    {r.provider
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  {r.provider}
                </span>
                <span className="ml-8 block text-[10px] font-normal text-slate-400">{r.code}</span>
              </td>
              <td className="py-2">
                <span className="block font-normal text-slate-700">{r.service}</span>
                <span className="block text-[11px] text-slate-400">
                  {r.customer} · {r.area}
                </span>
              </td>
              <td className="py-2">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11.5px] font-normal text-slate-600">
                  <Dot tone={r.tone} /> {r.status}
                </span>
              </td>
              <td className="py-2 text-right font-normal text-navy">
                {r.distanceKm != null ? `${r.distanceKm} km` : "—"}
              </td>
              <td className="py-2 text-right text-[11px] font-normal text-slate-500">
                {r.hasGps ? r.pingAge : "no GPS yet"}
              </td>
              <td className="py-2">
                <span className="flex flex-wrap items-center gap-1">
                  {r.navigation && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-normal text-blue-700">
                      <Navigation className="h-2.5 w-2.5" /> nav {r.navigation}
                    </span>
                  )}
                  {r.arrived && (
                    <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-normal text-orange-700">
                      arrived {r.arrived}
                    </span>
                  )}
                  {r.started && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-normal text-emerald-700">
                      work {r.started}
                    </span>
                  )}
                  {!r.navigation && !r.arrived && !r.started && (
                    <span className="text-[10px] text-slate-400">assigned</span>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── audit trail ────────────────────────────────────────────────── */
function logStartOfDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 0;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

function logEndOfDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 0;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

export function ActivityLog({ rows, showBooking = true, filterable = false }: { rows: ActivityRow[]; showBooking?: boolean; filterable?: boolean }) {
  const [query, setQuery] = useState("");
  const [actor, setActor] = useState("all");
  const [type, setType] = useState("all");
  const [range, setRange] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");

  const actors = useMemo(() => Array.from(new Set(rows.map((r) => r.actor).filter(Boolean))).sort(), [rows]);
  const types = useMemo(() => Array.from(new Set(rows.map((r) => r.type).filter(Boolean))).sort(), [rows]);

  const filtered = useMemo(() => {
    const now = Date.now();
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    const cutoff = range === "today" ? dayStart.getTime() : range === "7d" ? now - 7 * 86400000 : range === "30d" ? now - 30 * 86400000 : 0;
    const customFrom = range === "custom" ? logStartOfDay(fromDate) : 0;
    const customTo = range === "custom" && toDate ? logEndOfDay(toDate) : 0;
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (range === "custom") {
        if (customFrom && r.at < customFrom) return false;
        if (customTo && r.at > customTo) return false;
      } else if (cutoff && r.at < cutoff) return false;
      if (actor !== "all" && r.actor !== actor) return false;
      if (type !== "all" && r.type !== type) return false;
      if (q && ![r.title, r.detail, r.booking, r.service, r.provider, r.customer, r.type, r.status].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
    return sort === "oldest" ? [...list].reverse() : list;
  }, [rows, query, actor, type, range, fromDate, toDate, sort]);

  const activeFilters = [
    query.trim() ? `Search: "${query.trim()}"` : "",
    actor !== "all" ? `Actor: ${actor}` : "",
    type !== "all" ? `Event: ${type}` : "",
    range !== "all" ? `Time: ${range === "custom" ? `${fromDate || "start"} → ${toDate || "now"}` : range === "today" ? "Today" : range === "7d" ? "Last 7 days" : "Last 30 days"}` : "",
  ].filter(Boolean);

  function clearFilters() {
    setQuery(""); setActor("all"); setType("all"); setRange("all"); setFromDate(""); setToDate(""); setSort("newest");
  }

  if (rows.length === 0) {
    return (
      <div className="grid place-items-center rounded-xl border border-dashed border-slate-300 py-10 text-center">
        <ScrollText className="h-6 w-6 text-slate-400" />
        <p className="mt-2 max-w-xs text-sm text-slate-400">
          Nothing logged yet — every booking action is recorded here as it happens.
        </p>
      </div>
    );
  }

  return (
    <div>
      {filterable && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-[minmax(200px,1fr)_140px_150px_150px_140px]">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search booking, customer, provider, event..." className="w-full bg-transparent text-sm outline-none" />
            </label>
            <select value={actor} onChange={(e) => setActor(e.target.value)} aria-label="Filter by actor" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="all">All actors</option>
              {actors.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by event type" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="all">All event types</option>
              {types.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Filter by date range" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="all">All time</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="custom">Custom dates</option>
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as "newest" | "oldest")} aria-label="Sort order" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
            {range === "custom" && (
              <>
                <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="From date" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
                <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="To date" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
              </>
            )}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{filtered.length} of {rows.length} events</span>
            {activeFilters.map((label) => <span key={label} className="rounded-full bg-white px-2.5 py-1 text-[11px] text-orange-700 ring-1 ring-orange-200">{label}</span>)}
            {activeFilters.length > 0 && (
              <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50">
                <RotateCcw className="h-3 w-3" /> Clear filters
              </button>
            )}
          </div>
        </div>
      )}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No activity matches these filters.</div>
      ) : (
        <ol className="relative space-y-2.5 pl-4">
          <span className="absolute left-[3px] top-1 bottom-1 w-px bg-slate-200" aria-hidden />
          {filtered.map((r) => (
            <li key={r.id} className="relative">
              <span className="absolute -left-4 top-1.5 h-2 w-2 rounded-full bg-white ring-2 ring-slate-300" />
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-normal uppercase tracking-wide ${ACTOR_STYLE[r.actor] ?? ACTOR_STYLE.system}`}
                >
                  {r.actor}
                </span>
                <span className="text-[12.5px] font-normal text-navy">{r.title}</span>
                <span className="text-[10.5px] text-slate-400">{r.time}</span>
                {showBooking && (
                  <Link
                    href={`/admin/live-bookings`}
                    className="ml-auto text-[10.5px] font-normal text-blue-600 hover:underline"
                  >
                    {r.booking}
                  </Link>
                )}
              </div>
              {r.detail && (
                <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
                  {r.detail}
                  <span className="text-slate-400">
                    {" · "}
                    {r.service} · {r.provider}
                  </span>
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
