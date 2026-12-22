"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";

type Report = {
  id: string; serviceName: string; amount: number; providerName: string; providerId: string;
  phone: string; paymentMethod?: "cash" | "upi"; paymentReference?: string; serviceItems?: Array<{ id: string; name: string; price: number; quantity?: number; additional?: boolean }>;
  paymentReportedAt?: number; paymentStatus?: string; userId: string; date: string; slot: string;
  totalGst?: number; commission?: number; paymentReportedBy?: string;
};

type Summary = {
  verifiedCount: number;
  cashCollected: number;
  upiCollected: number;
  pendingReports: number;
  totalGst: number;
  totalCommission: number;
};

const inr = (value: number) => "₹" + Math.round(Number(value) || 0).toLocaleString("en-IN");

export default function BookingPaymentConfirmationsClient() {
  const [rows, setRows] = useState<Report[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string,string>>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/booking-payments", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load payment reports");
      setRows(data.reports ?? []);
      setSummary(data.summary ?? null);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Load failed"); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    // Load after mount; state updates must not run inside the effect body.
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function act(row: Report, action: "verify" | "dispute") {
    if (action === "verify" && !window.confirm(`Verify ₹${row.amount} ${row.paymentMethod?.toUpperCase()} payment for booking ${row.id}?`)) return;
    if (action === "dispute" && !note[row.id]?.trim()) { setMessage("Dispute note is required."); return; }
    setBusy(row.id); setMessage("");
    try {
      const res = await fetch("/api/admin/booking-payments", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: row.id, action, note: note[row.id] ?? "" }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update payment");
      setMessage(action === "verify" ? "Payment verified. Provider commission (10% of base price) has been debited from the provider wallet." : "Payment marked as disputed for follow-up.");
      await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Action failed"); }
    finally { setBusy(null); }
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-normal uppercase tracking-wider text-orange-600">Finance control</p>
        <h1 className="text-2xl font-normal text-navy">Booking Payment Confirmations</h1>
        <p className="mt-1 text-sm text-slate-500">Customers submit UPI reference IDs after paying the provider QR; providers report cash collection. Admin verifies every report before the booking is marked paid and commission is debited.</p></div>
      <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-normal"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}/> Refresh</button>
    </div>
    {summary && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-xs font-normal uppercase text-emerald-700">Cash collected</p><p className="mt-1 text-2xl font-normal text-emerald-900">{inr(summary.cashCollected)}</p></div>
      <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4"><p className="text-xs font-normal uppercase text-orange-700">UPI collected</p><p className="mt-1 text-2xl font-normal text-orange-900">{inr(summary.upiCollected)}</p></div>
      <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs font-normal uppercase text-slate-500">Total collected</p><p className="mt-1 text-2xl font-normal text-slate-900">{inr(summary.cashCollected + summary.upiCollected)}</p></div>
      <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4"><p className="text-xs font-normal uppercase text-blue-700">GST collected</p><p className="mt-1 text-2xl font-normal text-blue-900">{inr(summary.totalGst)}</p></div>
      <div className="rounded-2xl border border-purple-200 bg-purple-50 p-4"><p className="text-xs font-normal uppercase text-purple-700">Commission (wallet)</p><p className="mt-1 text-2xl font-normal text-purple-900">{inr(summary.totalCommission)}</p><p className="mt-0.5 text-[11px] text-purple-700">{summary.pendingReports} report(s) pending</p></div>
    </div>}
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><b>Verification rule:</b> UPI reports (from the customer or provider) should be checked against the bank/UPI statement using the reference ID. Cash reports require an admin cash reconciliation. A tap alone does not make a payment verified. Provider receives the full amount; Kaamdaar debits only 10% of the base price from the provider wallet.</div>
    {message && <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-800">{message}</p>}
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full min-w-[980px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Booking / Service","Provider","Amount / GST / Commission","Method / Reference","Reported at","Admin action"].map(x=><th key={x} className="px-4 py-3">{x}</th>)}</tr></thead>
        <tbody>{rows.map(row=><tr key={row.id} className="border-t border-slate-100 align-top">
          <td className="px-4 py-3"><b>{row.id}</b><div className="text-xs text-slate-500">{row.serviceName}</div>{row.serviceItems?.some(item => item.additional) && <div className="mt-1 text-[11px] text-amber-700">Additional work: {row.serviceItems.filter(item => item.additional).map(item => item.name).join(", ")}</div>}<div className="text-xs text-slate-400">{row.date} · {row.slot}</div></td>
          <td className="px-4 py-3"><b>{row.providerName}</b><div className="text-xs text-slate-500">{row.phone}</div></td>
          <td className="px-4 py-3"><b>₹{row.amount}</b><div className="text-xs text-slate-500">GST: {inr(row.totalGst ?? 0)}</div><div className="text-xs text-slate-500">Commission: {inr(row.commission ?? 0)}</div></td>
          <td className="px-4 py-3"><b className="uppercase">{row.paymentMethod ?? "—"}</b><div className="max-w-[220px] break-all text-xs text-slate-500">{row.paymentReference || "Cash — reconcile manually"}</div>{row.paymentReportedBy === row.userId && <div className="mt-0.5 text-[11px] text-orange-700">Reported by customer</div>}</td>
          <td className="px-4 py-3 text-xs text-slate-500">{row.paymentReportedAt ? new Date(row.paymentReportedAt).toLocaleString("en-IN") : "—"}<div className="mt-1 font-normal text-amber-700">{row.paymentStatus}</div></td>
          <td className="px-4 py-3">{row.paymentStatus === "reported" ? <div className="space-y-2">
            <input value={note[row.id] ?? ""} onChange={e=>setNote(s=>({...s,[row.id]:e.target.value}))} placeholder="Dispute note (if needed)" className="w-full rounded-lg border px-2 py-2 text-xs"/>
            <div className="flex gap-2"><button onClick={()=>void act(row,"verify")} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-normal text-white disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5"/> Verify</button>
            <button onClick={()=>void act(row,"dispute")} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-normal text-red-700 disabled:opacity-50"><ShieldAlert className="h-3.5 w-3.5"/> Dispute</button></div>
          </div> : row.paymentStatus === "disputed" ? <button onClick={()=>void act(row,"verify")} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-normal text-white disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5"/> Verify after review</button> : <span className="text-xs text-slate-500">Needs follow-up</span>}</td>
        </tr>)}</tbody>
      </table>
      {!loading && rows.length === 0 && <p className="p-10 text-center text-sm text-slate-400">No payment reports pending.</p>}
    </div>
  </div>;
}
