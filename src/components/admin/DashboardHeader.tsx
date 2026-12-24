"use client";

import { Download, RefreshCw } from "lucide-react";

export default function DashboardHeader({ exportRows }: { exportRows: Array<[string, string, string]> }) {
  function download() {
    const rows: string[][] = [["Section", "Metric", "Value"], ...exportRows];
    const csv = rows.map((row) => row.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "kaamdaar-admin-dashboard.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="relative mb-1 flex flex-wrap items-end justify-between gap-4 overflow-hidden rounded-3xl border border-blue-100 bg-gradient-to-br from-white via-white to-blue-50/80 p-6 shadow-[var(--shadow-card)] sm:p-8">
      <div className="relative">
        <h1 className="text-2xl font-normal tracking-tight text-navy sm:text-3xl">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Welcome back! Here&apos;s what&apos;s happening with Kaamdaar today.
        </p>
      </div>
      <div className="relative flex items-center gap-2">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-normal text-slate-600 shadow-sm transition hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
        <button
          type="button"
          onClick={download}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-normal text-white shadow-sm transition hover:bg-blue-700"
        >
          <Download className="h-3.5 w-3.5" /> Export Report
        </button>
      </div>
    </div>
  );
}
