"use client";

import { useEffect, useState } from "react";

type InvoiceRow = {
  bookingId: string; invoiceNo: string; customer: string; customerId: string;
  service: string; date: string; taxable: number; gstRate: number; gst: number;
  total: number; paymentMethod: string;
};
const inr = (n:number) => "₹" + n.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export default function InvoicesClient() {
  const [rows,setRows] = useState<InvoiceRow[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/admin/invoices",{cache:"no-store"})
      .then(async r => { const d=await r.json(); if(!r.ok) throw new Error(d.error||"Could not load invoices"); return d; })
      .then(d => { if(active) setRows(d.rows||[]); })
      .catch(e => { if(active) setError(e.message||"Could not load invoices"); })
      .finally(() => { if(active) setLoading(false); });
    return () => { active=false; };
  },[]);
  const filtered = rows.filter(r => [r.invoiceNo,r.customer,r.customerId,r.bookingId,r.service].join(" ").toLowerCase().includes(query.toLowerCase()));
  async function share(row:InvoiceRow) {
    setError("");
    try {
      const response=await fetch(`/api/bookings/${encodeURIComponent(row.bookingId)}/invoice`,{cache:"no-store"});
      if(!response.ok) throw new Error("Invoice PDF could not be prepared");
      const file=new File([await response.blob()],`${row.invoiceNo.replaceAll("/","-")}.pdf`,{type:"application/pdf"});
      if(navigator.share && navigator.canShare?.({files:[file]})) await navigator.share({title:row.invoiceNo,files:[file]});
      else throw new Error("File sharing is not supported here. Download the invoice and attach it manually.");
    } catch(e) { if(e instanceof Error && e.name!=="AbortError") setError(e.message); }
  }
  return <div className="space-y-5">
    <header><h1 className="text-2xl font-bold text-slate-900">Customer Invoices</h1>
      <p className="mt-1 text-sm text-slate-500">View and download verified invoices for every customer.</p></header>
    <div className="flex flex-wrap items-center gap-3">
      <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search invoice, customer, booking or service…" className="w-full max-w-md rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm"/>
      <span className="text-sm text-slate-500">{filtered.length} invoices</span>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Invoice","Customer","Service","Taxable","GST","Total","Date","Actions"].map(x=><th key={x} className="whitespace-nowrap px-4 py-3">{x}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {loading ? <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">Loading invoices…</td></tr> :
           filtered.length===0 ? <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No verified invoices found.</td></tr> :
           filtered.map(row=><tr key={row.bookingId} className="text-slate-700">
            <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">{row.invoiceNo}<div className="text-xs font-normal text-slate-400">{row.bookingId}</div></td>
            <td className="whitespace-nowrap px-4 py-3">{row.customer}</td><td className="px-4 py-3">{row.service}</td>
            <td className="whitespace-nowrap px-4 py-3">{inr(row.taxable)}</td><td className="whitespace-nowrap px-4 py-3">{inr(row.gst)} <span className="text-xs text-slate-400">({row.gstRate}%)</span></td>
            <td className="whitespace-nowrap px-4 py-3 font-semibold">{inr(row.total)}</td><td className="whitespace-nowrap px-4 py-3">{row.date}</td>
            <td className="whitespace-nowrap px-4 py-3"><div className="flex gap-2">
              <a className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white" href={`/api/bookings/${encodeURIComponent(row.bookingId)}/invoice`}>Download</a>
              <button onClick={()=>void share(row)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Share</button>
            </div></td>
           </tr>)}
        </tbody>
      </table>
    </div>
  </div>;
}
