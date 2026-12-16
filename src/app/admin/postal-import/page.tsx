"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const BATCH_SIZE = 300;
const EXPECTED_ROWS = 165625;

export default function PostalImportPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/postal-import")
      .then(async (response) => {
        if (response.status === 401) { setAuthed(false); return; }
        if (!response.ok) throw new Error("Production database status could not be read.");
        const data = await response.json() as { count: number };
        setTotal(data.count);
        setAuthed(true);
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : "Could not connect.");
        setAuthed(false);
      });
  }, []);

  async function upload() {
    if (!file || busy) return;
    setBusy(true); setError(""); setMessage(""); setProcessed(0);
    let batch: Record<string, unknown>[] = [];
    let imported = 0;
    let lineNumber = 0;
    let carry = "";
    try {
      const reader = file.stream().getReader();
      const decoder = new TextDecoder();
      async function sendBatch() {
        if (!batch.length) return;
        const response = await fetch("/api/admin/postal-import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: batch }),
        });
        const result = await response.json() as { error?: string; total?: number };
        if (!response.ok) throw new Error(result.error ?? "Batch upload failed.");
        imported += batch.length;
        setProcessed(imported);
        setTotal(result.total ?? null);
        batch = [];
      }
      while (true) {
        const { value, done } = await reader.read();
        carry += decoder.decode(value ?? new Uint8Array(), { stream: !done });
        const lines = carry.split(/\r?\n/);
        carry = done ? "" : (lines.pop() ?? "");
        for (const line of lines) {
          if (!line.trim()) continue;
          lineNumber++;
          let row: Record<string, unknown>;
          try { row = JSON.parse(line) as Record<string, unknown>; }
          catch { throw new Error(`Invalid JSON at line ${lineNumber}.`); }
          batch.push(row);
          if (batch.length === BATCH_SIZE) await sendBatch();
        }
        if (done) break;
      }
      if (carry.trim()) {
        lineNumber++;
        try { batch.push(JSON.parse(carry) as Record<string, unknown>); }
        catch { throw new Error(`Invalid JSON at line ${lineNumber}.`); }
      }
      await sendBatch();
      setMessage(`Import complete: ${imported.toLocaleString("en-IN")} records processed. Database total: ${(total ?? 0).toLocaleString("en-IN")}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import stopped. Re-uploading the same file is safe.");
      setMessage(`Processed before stop: ${imported.toLocaleString("en-IN")}. Re-upload to resume safely.`);
    } finally {
      setBusy(false);
    }
  }

  if (authed === null) return <main className="min-h-screen bg-slate-950 p-8 text-white">Checking admin access…</main>;
  if (!authed) return <main className="min-h-screen bg-slate-950 p-8 text-white"><h1 className="text-2xl font-normal">Admin login required</h1><Link className="mt-4 inline-block text-orange-300 underline" href="/admin/login">Sign in to Kaamdaar Admin</Link></main>;

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-white">
      <section className="mx-auto max-w-3xl rounded-3xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl sm:p-9">
        <p className="text-sm font-normal uppercase tracking-[0.2em] text-orange-300">Kaamdaar · Production Database</p>
        <h1 className="mt-3 text-3xl font-normal">India Postal Dataset Import</h1>
        <p className="mt-3 text-sm leading-6 text-slate-300">Upload the cleaned JSONL export. The browser streams it in small authenticated batches directly to the production MongoDB connection. Existing users, providers and bookings are not changed.</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-black/20 p-4"><p className="text-xs text-slate-400">Current postal records</p><p className="mt-1 text-2xl font-normal tabular-nums">{(total ?? 0).toLocaleString("en-IN")}</p></div>
          <div className="rounded-2xl bg-black/20 p-4"><p className="text-xs text-slate-400">Expected source rows</p><p className="mt-1 text-2xl font-normal tabular-nums">{EXPECTED_ROWS.toLocaleString("en-IN")}</p></div>
        </div>
        <label className="mt-7 block text-sm font-normal" htmlFor="postal-file">Cleaned postal JSONL file</label>
        <input ref={inputRef} id="postal-file" type="file" accept=".jsonl,.ndjson,.txt" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 p-3 text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-orange-300 file:px-4 file:py-2 file:font-normal file:text-slate-950" />
        {file && <p className="mt-2 text-xs text-slate-400">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</p>}
        <button type="button" onClick={upload} disabled={!file || busy} className="mt-5 w-full rounded-xl bg-orange-300 px-5 py-3 font-normal text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">{busy ? "Importing batches…" : "Start / Resume Production Import"}</button>
        {(busy || processed > 0) && <div className="mt-5"><div className="mb-2 flex justify-between text-xs text-slate-300"><span>Records processed</span><span className="tabular-nums">{processed.toLocaleString("en-IN")}</span></div><div className="h-3 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-orange-300 transition-all" style={{ width: `${Math.min(100, processed / EXPECTED_ROWS * 100)}%` }} /></div></div>}
        {message && <p className="mt-4 rounded-xl bg-emerald-400/10 p-3 text-sm text-emerald-200">{message}</p>}
        {error && <p className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
        <p className="mt-6 text-xs leading-5 text-slate-400">Safe retry: every record uses a stable ID and upsert. No collection is cleared. Only verified in-India coordinates are indexed for reverse geocoding; device GPS remains the exact location source.</p>
      </section>
    </main>
  );
}
