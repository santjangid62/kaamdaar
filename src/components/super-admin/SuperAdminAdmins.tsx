"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Search, ShieldCheck, Trash2, UserCheck, UserX, X } from "lucide-react";

type AdminRow = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  status: string;
  permissions?: string[] | string;
  lastSeen?: string;
};

const ROLES = ["Super Admin", "Operations", "Finance", "Support"];
const PERMISSIONS = ["bookings", "customers", "providers", "services", "finance", "cms", "reports", "settings", "admins", "complaints", "operations"];

const EMPTY_FORM = {
  name: "",
  email: "",
  phone: "",
  password: "",
  role: "Operations",
  status: "Active",
  permissions: [] as string[],
};

function permsOf(row: AdminRow): string[] {
  if (Array.isArray(row.permissions)) return row.permissions;
  if (typeof row.permissions === "string") return row.permissions.split(",").map((p) => p.trim()).filter(Boolean);
  return [];
}

export default function SuperAdminAdmins() {
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AdminRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState({ ...EMPTY_FORM });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch("/api/super-admin/admins", { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 401 ? "Session expired. Please sign in again." : "Could not load admins");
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

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setError("");
    setNotice("");
    setShowForm(true);
  }

  function openEdit(row: AdminRow) {
    setEditing(row);
    setForm({
      name: row.name ?? "",
      email: row.email ?? "",
      phone: row.phone ?? "",
      password: "",
      role: row.role ?? "Operations",
      status: row.status ?? "Active",
      permissions: permsOf(row),
    });
    setError("");
    setNotice("");
    setShowForm(true);
  }

  function togglePerm(p: string) {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(p) ? f.permissions.filter((x) => x !== p) : [...f.permissions, p],
    }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (editing) {
        const payload: Record<string, unknown> = {
          name: form.name,
          email: form.email,
          phone: form.phone,
          role: form.role,
          status: form.status,
          permissions: form.permissions,
        };
        if (form.password.trim()) payload.password = form.password;
        const r = await fetch(`/api/super-admin/admins/${encodeURIComponent(editing.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error(d.error ?? "Update failed");
        }
        setNotice(`${form.name || "Admin"} updated.`);
      } else {
        const r = await fetch("/api/super-admin/admins", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error(d.error ?? "Create failed");
        }
        setNotice(`${form.name || "Admin"} created.`);
      }
      setShowForm(false);
      setEditing(null);
      setForm({ ...EMPTY_FORM });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: AdminRow) {
    if (!window.confirm(`Delete admin ${row.name || row.email}? This cannot be undone.`)) return;
    setBusyId(row.id);
    setError("");
    setNotice("");
    try {
      const r = await fetch(`/api/super-admin/admins/${encodeURIComponent(row.id)}`, { method: "DELETE" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Delete failed");
      setNotice(`${row.name || row.email} deleted.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleStatus(row: AdminRow) {
    const next = row.status === "Active" ? "Suspended" : "Active";
    setBusyId(row.id);
    setError("");
    setNotice("");
    try {
      const r = await fetch(`/api/super-admin/admins/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Update failed");
      setNotice(`${row.name || row.email} is now ${next}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  const counts = useMemo(() => ({
    total: rows.length,
    active: rows.filter((r) => String(r.status).toLowerCase() === "active").length,
    suspended: rows.filter((r) => String(r.status).toLowerCase() !== "active").length,
    superAdmins: rows.filter((r) => r.role === "Super Admin").length,
  }), [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => `${r.name} ${r.email} ${r.role}`.toLowerCase().includes(q));
  }, [query, rows]);

  const inputClass = "mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-50";
  const labelClass = "block text-xs font-normal text-slate-600";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-normal uppercase tracking-wider text-orange-600">
            <ShieldCheck size={15} /> Super Admin
          </div>
          <h1 className="text-2xl font-normal tracking-tight text-navy">Admin Users</h1>
          <p className="mt-1 text-sm text-slate-500">
            Create back-office admins, set their role and permissions, reset passwords, or suspend access.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search admins…" className="w-36 bg-transparent text-xs outline-none placeholder:text-slate-400 sm:w-48" />
          </label>
          <button type="button" onClick={openCreate} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-normal text-white shadow-sm transition hover:bg-blue-700">
            <Plus size={14} /> New Admin
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[["Total admins", counts.total], ["Active", counts.active], ["Suspended", counts.suspended], ["Super Admins", counts.superAdmins]].map(([label, value]) => (
          <div key={String(label)} className="card p-4">
            <p className="text-xs font-normal text-slate-500">{String(label)}</p>
            <p className="mt-1 text-2xl font-normal text-navy">{Number(value).toLocaleString("en-IN")}</p>
          </div>
        ))}
      </div>

      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</p>}
      {error && !showForm && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {showForm && (
        <form onSubmit={submit} className="card space-y-4 p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-normal text-navy">{editing ? `Edit admin — ${editing.name || editing.email}` : "Create new admin"}</h2>
            <button type="button" onClick={() => { setShowForm(false); setEditing(null); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close form">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className={labelClass}>Full name
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} required />
            </label>
            <label className={labelClass}>Email (login id)
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} required />
            </label>
            <label className={labelClass}>Phone (optional)
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} placeholder="+919876543210" />
            </label>
            <label className={labelClass}>{editing ? "New password (leave blank to keep current)" : "Password"}
              <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputClass} required={!editing} minLength={editing ? undefined : 6} placeholder={editing ? "••••••••" : "Minimum 6 characters"} />
            </label>
            <label className={labelClass}>Role
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputClass}>
                {ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
            </label>
            <label className={labelClass}>Status
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputClass}>
                <option>Active</option>
                <option>Suspended</option>
              </select>
            </label>
          </div>
          <div>
            <p className="mb-2 text-xs font-normal text-slate-600">Permissions <span className="text-slate-400">(Super Admin role always gets all access)</span></p>
            <div className="flex flex-wrap gap-2">
              {PERMISSIONS.map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => togglePerm(p)}
                  className={`rounded-full border px-3 py-1 text-xs font-normal capitalize transition ${form.permissions.includes(p) ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-normal text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50">
              {saving && <Loader2 size={14} className="animate-spin" />} {editing ? "Save changes" : "Create admin"}
            </button>
            <button type="button" onClick={() => { setShowForm(false); setEditing(null); }} className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-normal text-slate-600">
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="card p-10 text-center text-sm text-slate-500">Loading admins…</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400">
                <th className="px-4 py-3 font-normal">Name</th>
                <th className="px-4 py-3 font-normal">Email</th>
                <th className="px-4 py-3 font-normal">Role</th>
                <th className="px-4 py-3 font-normal">Status</th>
                <th className="px-4 py-3 font-normal">Permissions</th>
                <th className="px-4 py-3 font-normal">Last seen</th>
                <th className="px-4 py-3 text-right font-normal">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const perms = permsOf(r);
                const busy = busyId === r.id;
                const active = String(r.status).toLowerCase() === "active";
                return (
                  <tr key={r.id} className="border-b border-slate-50 transition hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-normal text-navy">{r.name || "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{r.email}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-normal ${r.role === "Super Admin" ? "bg-orange-50 text-orange-700" : "bg-blue-50 text-blue-700"}`}>{r.role || "—"}</span>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" disabled={busy} onClick={() => void toggleStatus(r)} className={`rounded-full px-2.5 py-1 text-[10px] font-normal transition disabled:opacity-50 ${active ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-rose-50 text-rose-700 hover:bg-rose-100"}`} title={active ? "Click to suspend" : "Click to activate"}>
                        {r.status || "Active"}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      {perms.length ? (
                        <div className="flex flex-wrap gap-1">
                          {perms.length > 6 ? (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-normal text-blue-700">{perms.length} permissions</span>
                          ) : perms.map((p) => (
                            <span key={p} className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-normal capitalize text-blue-700">{p}</span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">none</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{r.lastSeen ? new Date(r.lastSeen).toLocaleString("en-IN") : "Never"}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => openEdit(r)} className="rounded-md p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600" title="Edit admin">
                          <Pencil size={14} />
                        </button>
                        <button type="button" disabled={busy} onClick={() => void toggleStatus(r)} className="rounded-md p-1.5 text-slate-400 transition hover:bg-amber-50 hover:text-amber-600 disabled:opacity-50" title={active ? "Suspend admin" : "Activate admin"}>
                          {active ? <UserX size={14} /> : <UserCheck size={14} />}
                        </button>
                        <button type="button" disabled={busy} onClick={() => void remove(r)} className="rounded-md p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50" title="Delete admin">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length && <p className="py-8 text-center text-sm text-slate-400">{query ? "No admins match your search." : "No admin users yet."}</p>}
        </div>
      )}
    </div>
  );
}
