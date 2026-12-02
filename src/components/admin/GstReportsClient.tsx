"use client";

import { useState } from "react";

export default function GstReportsClient() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function getReport() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/gst-reports?year=${year}&month=${month}`, { credentials: "same-origin" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "GST report download failed");
      }
      const blob = await response.blob();
      const filename = `Kaamdaar-GST-Report-${year}-${String(month).padStart(2, "0")}.csv`;
      return new File([blob], filename, { type: "text/csv;charset=utf-8" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to download GST report");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    const file = await getReport();
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function share() {
    const file = await getReport();
    if (!file) return;
    if (navigator.canShare?.({ files: [file] }) && navigator.share) {
      try {
        await navigator.share({ title: "Kaamdaar Monthly GST Report", text: "Monthly GST report for CA review.", files: [file] });
      } catch (e) {
        if (e instanceof Error && e.name !== "AbortError") setError(e.message);
      }
    } else {
      setError("Direct file sharing is not supported in this browser. Download the CSV and attach it to your CA email or WhatsApp.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Monthly GST Reports</h1>
        <p className="mt-1 text-sm text-slate-500">Download the verified, paid invoice register for your CA. Reports use the saved GST Settings, including the configured tax rate and seller details.</p>
      </div>
      <section className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">Month
            <select className="mt-2 w-full rounded-xl border border-slate-300 p-3" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{new Date(2000, m - 1, 1).toLocaleString("en-IN", { month: "long" })}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">Year
            <input className="mt-2 w-full rounded-xl border border-slate-300 p-3" type="number" min="2020" max="2100" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </label>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <button disabled={busy} onClick={download} className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{busy ? "Preparing..." : "Download GST CSV"}</button>
          <button disabled={busy} onClick={share} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-800 disabled:opacity-50">Share with CA</button>
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
        <p className="mt-5 text-xs leading-5 text-slate-500">Only completed bookings with Admin-verified payment are included. Confirm GST registration, GSTIN, SAC classification, place of supply and tax treatment with your CA before filing.</p>
      </section>
    </div>
  );
}
