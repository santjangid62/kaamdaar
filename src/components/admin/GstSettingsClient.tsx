"use client";

import { useEffect, useState } from "react";

type Settings = {
  legalName: string; tradeName: string; gstin: string;
  registrationType: "regular" | "composition" | "unregistered";
  gstEnabled: boolean; gstRate: number; sacCode: string; serviceDescription: string;
  addressLine1: string; addressLine2: string; city: string; state: string; stateCode: string; pincode: string;
  invoicePrefix: string; invoiceNumberFormat: string; financialYearStartMonth: number;
  invoiceTerms: string; invoiceFooter: string;
};
const defaults: Settings = {
  legalName: "", tradeName: "Kaamdaar", gstin: "", registrationType: "unregistered",
  gstEnabled: true, gstRate: 5, sacCode: "", serviceDescription: "Home services",
  addressLine1: "", addressLine2: "", city: "", state: "Rajasthan", stateCode: "08", pincode: "",
  invoicePrefix: "KDM", invoiceNumberFormat: "{PREFIX}/{YYYYMM}/{SEQUENCE}",
  financialYearStartMonth: 4, invoiceTerms: "", invoiceFooter: "Thank you for choosing Kaamdaar.",
};
const fields: Array<{ key: keyof Settings; label: string; hint?: string }> = [
  { key: "legalName", label: "Legal business name" },
  { key: "tradeName", label: "Trade / brand name" },
  { key: "gstin", label: "GSTIN", hint: "15-character GST identification number" },
  { key: "sacCode", label: "SAC code" },
  { key: "serviceDescription", label: "Service description" },
  { key: "addressLine1", label: "Registered address line 1" },
  { key: "addressLine2", label: "Address line 2" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "stateCode", label: "GST state code" },
  { key: "pincode", label: "PIN code" },
  { key: "invoicePrefix", label: "Invoice prefix" },
];
export default function GstSettingsClient() {
  const [form, setForm] = useState<Settings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/admin/gst-settings", { cache: "no-store" })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Could not load GST settings"); return d; })
      .then(d => { if (active) setForm({ ...defaults, ...d.settings }); })
      .catch(e => { if (active) setError(e.message || "Could not load settings"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  function change<K extends keyof Settings>(key: K, value: Settings[K]) {
    setForm(old => ({ ...old, [key]: value }));
  }
  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/gst-settings", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "GST settings could not be saved");
      setForm({ ...defaults, ...data.settings });
      setNotice("GST Settings saved successfully. New invoices and reports will use these settings.");
    } catch (e) { setError(e instanceof Error ? e.message : "Save failed"); }
    finally { setSaving(false); }
  }
  const inputClass = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500";
  if (loading) return <div className="p-6 text-sm text-slate-500">Loading GST Settings…</div>;
  return <div className="space-y-6">
    <header>
      <h1 className="text-2xl font-bold text-slate-900">GST Settings</h1>
      <p className="mt-1 text-sm text-slate-500">Maintain seller, tax, place-of-supply and invoice configuration in one place.</p>
    </header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-slate-900">Business & GST Registration</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {fields.slice(0, 5).map(f => <label key={f.key} className="text-sm font-semibold text-slate-700">{f.label}<input className={inputClass} value={String(form[f.key])} onChange={e => change(f.key, e.target.value as never)} />{f.hint && <span className="mt-1 block text-xs font-normal text-slate-500">{f.hint}</span>}</label>)}
        <label className="text-sm font-semibold text-slate-700">Registration type<select className={inputClass} value={form.registrationType} onChange={e => change("registrationType", e.target.value as Settings["registrationType"])}><option value="regular">Regular</option><option value="composition">Composition</option><option value="unregistered">Unregistered</option></select></label>
        <label className="text-sm font-semibold text-slate-700">GST status<select className={inputClass} value={String(form.gstEnabled)} onChange={e => change("gstEnabled", e.target.value === "true")}><option value="true">Enabled</option><option value="false">Disabled</option></select></label>
        <label className="text-sm font-semibold text-slate-700">GST rate (%)<input type="number" min="0" max="100" step="0.01" className={inputClass} value={form.gstRate} onChange={e => change("gstRate", Number(e.target.value))} /></label>
      </div>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-slate-900">Registered Address & Place of Supply</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {fields.slice(5).map(f => <label key={f.key} className="text-sm font-semibold text-slate-700">{f.label}<input className={inputClass} value={String(form[f.key])} onChange={e => change(f.key, e.target.value as never)} /></label>)}
      </div>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-slate-900">Invoice Configuration</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">Invoice number format<input className={inputClass} value={form.invoiceNumberFormat} onChange={e => change("invoiceNumberFormat", e.target.value)} /></label>
        <label className="text-sm font-semibold text-slate-700">Financial year start month<select className={inputClass} value={form.financialYearStartMonth} onChange={e => change("financialYearStartMonth", Number(e.target.value))}>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{new Date(2000,i,1).toLocaleString("en-IN",{month:"long"})}</option>)}</select></label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Invoice terms<textarea rows={3} className={inputClass} value={form.invoiceTerms} onChange={e => change("invoiceTerms", e.target.value)} /></label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Invoice footer<textarea rows={2} className={inputClass} value={form.invoiceFooter} onChange={e => change("invoiceFooter", e.target.value)} /></label>
      </div>
      <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">Tax rate and classification must be confirmed by your CA. This settings screen stores your configuration; it does not itself confirm legal GST applicability.</p>
      <button onClick={save} disabled={saving} className="mt-5 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save GST Settings"}</button>
    </section>
  </div>;
}
