"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  CreditCard,
  IdCard,
  Loader2,
  Printer,
  QrCode,
  RefreshCcw,
  Search,
  ShieldCheck,
} from "lucide-react";

type ProviderCardRow = {
  id: string;
  name: string;
  phone: string;
  email: string;
  emergencyContact: string;
  city: string;
  profilePhoto: string;
  services: string[];
  verified: boolean;
  policeVerified: boolean;
  qrCode: string;
  qrIssuedAt: number;
  idCardNumber: string;
};

export default function ProviderIdCardsClient() {
  const [providers, setProviders] = useState<ProviderCardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/admin/providers/qr", { cache: "no-store" });
      const data = await res.json().catch(() => ({})) as { providers?: ProviderCardRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Could not load providers");
      setProviders(data.providers || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load providers");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const missingQr = providers.filter((p) => !p.qrCode);
  const withQr = providers.filter((p) => p.qrCode);

  async function runQr(ids: string[] | undefined, regenerate: boolean) {
    const key = regenerate
      ? (ids && ids.length === 1 ? `regen:${ids[0]}` : `regen:${ids && ids.length > 1 ? "selected" : "all"}`)
      : (ids && ids.length === 1 ? ids[0] : "all");
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/providers/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          ids && ids.length > 0 ? { providerIds: ids, regenerate } : { all: true, regenerate },
        ),
      });
      const data = await res.json().catch(() => ({})) as {
        providers?: ProviderCardRow[];
        generated?: number;
        skipped?: number;
        regenerated?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "QR generation failed");
      setProviders(data.providers || []);
      if (regenerate) {
        setNotice(
          data.regenerated
            ? `${data.regenerated} Provider QR code(s) regenerated. Old QR codes are now invalid.`
            : "No QR was regenerated.",
        );
      } else {
        setNotice(
          data.generated
            ? `${data.generated} Provider QR code(s) generated.`
            : "No new QR was generated — existing QR codes already exist.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "QR generation failed");
    } finally {
      setBusy("");
    }
  }

  function generateQr(ids?: string[]) {
    return runQr(ids, false);
  }

  function regenerateQr(ids: string[]) {
    const count = ids.length;
    if (count === 0) return Promise.resolve();
    const ok = window.confirm(
      count === 1
        ? "Regenerate this Provider QR? The old QR and printed ID card will stop working."
        : `Regenerate QR for ${count} selected Providers? Old QR codes and printed ID cards will stop working.`,
    );
    if (!ok) return Promise.resolve();
    return runQr(ids, true);
  }

  function openPrint(ids: string[], all = false) {
    const query = all ? "all=1" : `ids=${encodeURIComponent(ids.join(","))}`;
    window.open(`/admin/provider-id-cards/print?${query}`, "_blank", "noopener");
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return providers;
    return providers.filter((p) =>
      [p.name, p.phone, p.email, p.city, p.idCardNumber, ...p.services]
        .some((value) => String(value ?? "").toLowerCase().includes(q)),
    );
  }, [providers, search]);

  const allFilteredSelected = filtered.length > 0 && filtered.every((p) => selected.includes(p.id));
  const selectedWithQr = selected.filter((id) => withQr.some((p) => p.id === id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-normal text-slate-900">
            <IdCard className="h-6 w-6 text-orange-600" /> Provider ID Cards
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Generate a unique QR and download a professional ID card for one Provider or all Providers together.
            Each QR scans to the public verification page. Admin can regenerate a Provider QR when needed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-normal text-slate-700 hover:bg-slate-50"
          >
            <RefreshCcw className="h-4 w-4" /> Refresh
          </button>
          <button
            type="button"
            disabled={busy !== "" || missingQr.length === 0}
            onClick={() => void generateQr()}
            className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-normal text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
            Generate all missing QR ({missingQr.length})
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Total Providers", providers.length, "bg-white text-slate-900"],
          ["QR Generated", withQr.length, "bg-emerald-50 text-emerald-800"],
          ["QR Pending", missingQr.length, "bg-amber-50 text-amber-800"],
        ].map(([label, value, cls]) => (
          <div key={String(label)} className={`rounded-2xl border border-slate-200 p-5 shadow-sm ${cls}`}>
            <p className="text-xs font-normal uppercase tracking-wide opacity-75">{label}</p>
            <p className="mt-1 text-3xl font-normal">{value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search provider, phone, email, service…"
              className="min-w-[220px] flex-1 py-2.5 text-sm outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={selectedWithQr.length === 0 || busy !== ""}
              onClick={() => void regenerateQr(selectedWithQr)}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-normal text-amber-800 disabled:opacity-50"
            >
              {busy === "regen:selected" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCcw className="h-4 w-4" />} Regenerate selected QR ({selectedWithQr.length})
            </button>
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={() => openPrint(selected)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-normal text-slate-700 disabled:opacity-50"
            >
              <Printer className="h-4 w-4" /> Download selected ID Cards ({selected.length})
            </button>
            <button
              type="button"
              disabled={withQr.length === 0}
              onClick={() => openPrint([], true)}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-normal text-white disabled:opacity-50"
            >
              <CreditCard className="h-4 w-4" /> Download all ID Cards ({withQr.length})
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">No Provider found.</p>
          ) : (
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="w-10 px-3 py-3">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelected((cur) => [...new Set([...cur, ...filtered.map((p) => p.id)])]);
                        } else {
                          setSelected((cur) => cur.filter((id) => !filtered.some((p) => p.id === id)));
                        }
                      }}
                    />
                  </th>
                  <th className="px-3 py-3">Provider</th>
                  <th className="px-3 py-3">Contact</th>
                  <th className="px-3 py-3">Services &amp; Area</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Unique QR</th>
                  <th className="px-3 py-3 text-right">ID Card</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id} className="border-b border-slate-100 align-middle">
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selected.includes(p.id)}
                        onChange={(e) => setSelected((cur) =>
                          e.target.checked ? [...new Set([...cur, p.id])] : cur.filter((id) => id !== p.id))}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        {p.profilePhoto ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.profilePhoto} alt={p.name} className="h-11 w-11 rounded-xl border border-slate-200 object-cover" />
                        ) : (
                          <div className="grid h-11 w-11 place-items-center rounded-xl bg-slate-100 text-sm text-slate-500">
                            {p.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-normal text-slate-900">{p.name}</p>
                          <p className="text-xs text-slate-500">{p.idCardNumber}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      <p>{p.phone || "—"}</p>
                      <p className="text-slate-400">{p.email || "Email not set"}</p>
                    </td>
                    <td className="max-w-[240px] px-3 py-3 text-xs text-slate-600">
                      <p className="line-clamp-2">{p.services.length ? p.services.join(", ") : "—"}</p>
                      <p className="text-slate-400">{p.city || "—"}</p>
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${p.verified ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                        <BadgeCheck className="h-3 w-3" /> {p.verified ? "Verified" : "Unverified"}
                      </span>
                      <span className={`mt-1 flex w-fit items-center gap-1 rounded-full px-2 py-0.5 ${p.policeVerified ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}>
                        <ShieldCheck className="h-3 w-3" /> {p.policeVerified ? "Police verified" : "Police pending"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {p.qrCode ? (
                        <div className="flex items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/providers/qr/${encodeURIComponent(p.qrCode)}`}
                            alt={`${p.name} QR`}
                            className="h-12 w-12 rounded-lg border border-slate-200 bg-white object-contain"
                          />
                          <div className="flex flex-col items-start gap-1">
                            <span className="text-xs text-emerald-700">QR ready</span>
                            <button
                              type="button"
                              disabled={busy !== ""}
                              onClick={() => void regenerateQr([p.id])}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-normal text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                            >
                              {busy === `regen:${p.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3 w-3" />}
                              Regenerate
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy !== ""}
                          onClick={() => void generateQr([p.id])}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-normal text-orange-700 disabled:opacity-50"
                        >
                          {busy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <QrCode className="h-3.5 w-3.5" />}
                          Generate QR
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        disabled={!p.qrCode}
                        title={p.qrCode ? "Download / Print ID Card" : "Generate QR first"}
                        onClick={() => openPrint([p.id])}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-normal text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Printer className="h-3.5 w-3.5" /> ID Card
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          ID Card download opens a print-ready page. Use “Print / Save PDF” there to save one card or a full batch.
        </p>
      </div>
    </div>
  );
}
