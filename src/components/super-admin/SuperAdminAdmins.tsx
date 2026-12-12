"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Plus, ShieldCheck, Trash2, UserCog } from "lucide-react";

type AdminRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  permissions?: string[] | string;
  lastSeen?: string;
};

const ROLES = ["Super Admin", "Operations", "Finance", "Support"];
const PERMISSIONS = ["bookings", "customers", "providers", "services", "finance", "cms", "reports", "settings", "admins", "complaints", "operations"];

export default function SuperAdminAdmins() {
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "Operations",
    status: "Active",
    permissions: [] as string[],
  });

  async function load() {
    setLoading(true);
    setError("");
    try {
      const r = await fetch("/api/super-admin/admins", { cache: "no-store" });
      if (!r.ok) throw new Error("Could not load admins");
      const d = await r.json();
      setRows(d.rows ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, []);

  function togglePerm(p: string) {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(p)
        ? f.permissions.filter((x) => x !== p)
        : [...f.permissions, p],
    }));
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const r = await fetch("/api/super-admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error ?? "Create failed");
      }
      setShowForm(false);
      setForm({ name: "", email: "", password: "", role: "Operations", status: "Active", permissions: [] });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this admin?")) return;
    await fetch(`/api/super-admin/admins/${id}`, { method: "DELETE" });
    await load();
  }

  async function toggleStatus(row: AdminRow) {
    const next = row.status === "Active" ? "Suspended" : "Active";
    await fetch(`/api/super-admin/admins/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    await load();
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-blue-100 bg-gradient-to-r from-white to-blue-50 p-5 shadow-sm">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-orange-600">
            <ShieldCheck size={15} /> Super Admin
          </div>
          <h1 className="text-2xl font-black tracking-tight text-[#102a56]">Admin Users</h1>
          <p className="mt-1 text-sm text-slate-500">Create admins and assign permissions</p>
        </div>
        <div className="flex gap-2">
          <Link href="/super-admin" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600">
            <ArrowLeft size={14} /> Dashboard
          </Link>
          <button onClick={() => setShowForm((v) => !v)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white">
            <Plus size={14} /> New Admin
          </button>
        </div>
      </header>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {showForm && (
        <form onSubmit={create} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">Name
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" required />
            </label>
            <label className="text-xs font-semibold text-slate-600">Email
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" required />
            </label>
            <label className="text-xs font-semibold text-slate-600">Password
              <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" required />
            </label>
            <label className="text-xs font-semibold text-slate-600">Role
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                {ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
            </label>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-600">Permissions</p>
            <div className="flex flex-wrap gap-2">
              {PERMISSIONS.map((p) => (
                <button
                  type="button"
                  key={p}
                  onClick={() => togglePerm(p)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${form.permissions.includes(p) ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
              {saving && <Loader2 size={14} className="animate-spin" />} Create
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="rounded-xl border bg-white p-10 text-center text-sm text-slate-500">Loading…</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b text-slate-400">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Permissions</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const perms = Array.isArray(r.permissions) ? r.permissions : (typeof r.permissions === "string" ? r.permissions.split(",") : []);
                return (
                  <tr key={r.id} className="border-b border-slate-50">
                    <td className="px-4 py-3 font-semibold text-[#102a56]">{r.name}</td>
                    <td className="px-4 py-3">{r.email}</td>
                    <td className="px-4 py-3">{r.role}</td>
                    <td className="px-4 py-3">
                      <button onClick={() => toggleStatus(r)} className={`rounded-full px-2 py-1 text-[10px] font-bold ${r.status === "Active" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                        {r.status}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {perms.length ? perms.map((p) => <span key={p} className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">{p}</span>) : <span className="text-slate-400">none</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => remove(r.id)} className="text-red-600 hover:text-red-800"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-6 text-center text-sm text-slate-400">No admin users yet.</p>}
        </div>
      )}
    </div>
  );
}
