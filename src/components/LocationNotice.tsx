"use client";

import Image from "next/image";
import { LoaderCircle, Navigation, ShieldCheck, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { isStaffPath, useApp } from "./AppProvider";
import { useLang } from "../lib/i18n";

// Login pages must stay usable: the location gate covers the whole screen and
// would block the Send OTP button, so it never shows on auth screens.
const AUTH_PATHS = ["/login", "/provider", "/admin/login", "/super-admin/login"];
const isAuthPath = (pathname: string | null) =>
  !!pathname && AUTH_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

/** Full-screen location gate shown first on every web workspace. */
export default function LocationNotice() {
  const { locating, locationError, locationPromptVisible, detectLocation, dismissLocationPrompt } = useApp();
  const pathname = usePathname();
  const { s } = useLang();
  const isStaff = isStaffPath(pathname);
  const heading = isStaff ? s.location.staffTitle : s.location.gateTitle;
  const intro = isStaff ? s.location.staffIntro : s.location.gateIntro;
  if (!locationPromptVisible || isAuthPath(pathname)) return null;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-y-auto bg-white px-4 py-8" role="dialog" aria-modal="true" aria-labelledby="location-gate-title">
      {!isStaff && (
        <button type="button" onClick={dismissLocationPrompt} aria-label={s.location.close} className="absolute right-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200">
          <X className="h-5 w-5" />
        </button>
      )}
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <Image src="/kaamdaar-logo.png" alt="Kaamdaar" width={180} height={48} priority className="h-12 w-auto" />
        <h2 id="location-gate-title" className="mt-8 text-2xl font-normal tracking-tight text-slate-900">{heading}</h2>
        <p className="mt-2 max-w-xs text-sm leading-6 text-slate-600">{intro}</p>
        <div className="mt-6 flex w-full items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-left">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
          <p className="text-xs leading-5 text-slate-600">{s.location.gateNote}</p>
        </div>
        {locationError && <p role="alert" className="mt-4 w-full rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">{locationError}</p>}
        <button type="button" onClick={() => void detectLocation()} disabled={locating} className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-400 to-amber-400 px-5 py-4 text-base font-normal text-[#102b46] shadow-lg shadow-orange-200 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-wait disabled:opacity-70">
          {locating ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Navigation className="h-5 w-5" />}
          {locating ? s.location.locating : locationError ? s.location.tryAgain : s.location.allowContinue}
        </button>
        <p className="mt-4 text-center text-[11px] leading-5 text-slate-600">{s.location.gatePermission}</p>
        {!isStaff && (
          <button type="button" onClick={dismissLocationPrompt} className="mt-3 w-full rounded-xl px-4 py-2 text-sm font-normal text-slate-600 transition hover:bg-slate-100 hover:text-slate-700">
            {s.location.dismiss}
          </button>
        )}
      </div>
    </div>
  );
}
