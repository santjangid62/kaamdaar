"use client";

import { BadgeCheck, Phone, Printer, ShieldCheck } from "lucide-react";

export type IdCardData = {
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
  idCardNumber: string;
};

export default function ProviderIdCardPrint({ cards }: { cards: IdCardData[] }) {
  return (
    <main className="min-h-screen bg-slate-200 p-6 print:bg-white print:p-0">
      <style>{`
        @page { size: A4; margin: 10mm; }
        @media print {
          .no-print { display: none !important; }
          .id-card { break-inside: avoid; page-break-inside: avoid; box-shadow: none !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { background: #fff !important; }
        }
      `}</style>
      <div className="no-print mx-auto mb-5 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-lg font-normal text-slate-900">Provider ID Cards</h1>
          <p className="text-xs text-slate-500">{cards.length} card(s) ready. Use Print / Save PDF to download.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.close()}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-normal text-slate-600"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-normal text-white"
          >
            <Printer className="h-4 w-4" /> Print / Save PDF
          </button>
        </div>
      </div>

      {cards.length === 0 ? (
        <p className="mx-auto max-w-md rounded-2xl bg-white p-8 text-center text-sm text-slate-500">
          No Provider ID card is ready. Generate the Provider QR first.
        </p>
      ) : (
        <div className="mx-auto grid max-w-5xl gap-5 sm:grid-cols-2 print:max-w-none print:grid-cols-2 print:gap-4">
          {cards.map((p) => (
            <article
              key={p.id}
              className="id-card relative overflow-hidden rounded-[22px] border border-slate-300 bg-white text-slate-900 shadow-lg"
              style={{ width: "100%", maxWidth: "88mm", minHeight: "132mm", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
            >
              {/* Header */}
              <header
                className="relative px-5 pb-5 pt-4 text-white"
                style={{ background: "linear-gradient(90deg, #071B30 0%, #0E2E52 55%, #12406F 100%)", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-normal uppercase tracking-[0.28em] text-amber-400">Kaamdaar</p>
                    <p className="mt-0.5 text-[13px] font-normal tracking-wide">PROFESSIONAL ID CARD</p>
                  </div>
                  <span className="rounded-full border border-amber-400/60 bg-amber-400/15 px-2.5 py-1 text-[9px] font-normal uppercase tracking-wider text-amber-300">
                    Verified Pro
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-4">
                  {p.profilePhoto ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.profilePhoto}
                      alt={p.name}
                      className="h-[76px] w-[76px] rounded-2xl border-2 border-amber-400 object-cover shadow"
                    />
                  ) : (
                    <div className="grid h-[76px] w-[76px] place-items-center rounded-2xl border-2 border-amber-400 bg-white/10 text-2xl text-amber-300">
                      {p.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2
                      className="break-words text-[18px] font-medium leading-snug text-white"
                      style={{ color: "#ffffff" }}
                    >
                      {p.name}
                    </h2>
                    <p className="mt-1 font-mono text-[10px] tracking-wider text-amber-200">{p.idCardNumber}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] ${p.verified ? "bg-emerald-400/20 text-emerald-200" : "bg-white/10 text-white/70"}`}>
                        <BadgeCheck className="h-2.5 w-2.5" /> {p.verified ? "ID Verified" : "ID Pending"}
                      </span>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] ${p.policeVerified ? "bg-sky-400/20 text-sky-200" : "bg-white/10 text-white/70"}`}>
                        <ShieldCheck className="h-2.5 w-2.5" /> {p.policeVerified ? "Police Verified" : "Police Pending"}
                      </span>
                    </div>
                  </div>
                </div>
              </header>

              {/* Body */}
              <div className="grid grid-cols-[1fr_auto] gap-3 px-5 py-4">
                <div className="min-w-0 space-y-2.5 text-[10.5px] leading-4">
                  <div>
                    <p className="text-[8.5px] font-normal uppercase tracking-wider text-slate-400">Services</p>
                    <p className="font-normal text-slate-800">{p.services.length ? p.services.join(", ") : "—"}</p>
                  </div>
                  <div>
                    <p className="text-[8.5px] font-normal uppercase tracking-wider text-slate-400">Service Areas</p>
                    <p className="font-normal text-slate-800">{p.city || "—"}</p>
                  </div>
                  <div className="space-y-1.5 border-t border-slate-200 pt-2">
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-3 w-3 shrink-0 text-orange-600" />
                      <span className="text-[8.5px] uppercase tracking-wider text-slate-400">Mobile</span>
                      <span className="ml-auto font-normal text-slate-900">{p.phone || "—"}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <span className="grid h-3 w-3 shrink-0 place-items-center text-[9px] text-orange-600">@</span>
                      <span className="text-[8.5px] uppercase tracking-wider text-slate-400">Email</span>
                      <span className="ml-auto max-w-[115px] truncate font-normal text-slate-900">{p.email || "—"}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <span className="grid h-3 w-3 shrink-0 place-items-center text-[9px] font-normal text-red-600">!</span>
                      <span className="text-[8.5px] uppercase tracking-wider text-slate-400">Emergency</span>
                      <span className="ml-auto font-normal text-slate-900">{p.emergencyContact || "—"}</span>
                    </p>
                  </div>
                </div>

                {/* QR block */}
                <div className="flex w-[86px] flex-col items-center justify-start rounded-xl border border-slate-200 bg-slate-50 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/providers/qr/${encodeURIComponent(p.qrCode)}`}
                    alt={`${p.name} verification QR`}
                    className="h-[68px] w-[68px] rounded-md bg-white object-contain"
                  />
                  <p className="mt-1.5 text-center text-[7.5px] font-normal uppercase leading-3 tracking-wider text-slate-500">
                    Scan to verify Provider
                  </p>
                </div>
              </div>

              {/* Footer */}
              <footer className="flex items-center justify-between border-t border-slate-200 bg-[#071B30] px-5 py-2.5 text-[8px] text-slate-300">
                <span>Official Kaamdaar Professional</span>
                <span className="font-mono tracking-wider text-amber-300">ID: {p.idCardNumber}</span>
              </footer>
              <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400" />
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
