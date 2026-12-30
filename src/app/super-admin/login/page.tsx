"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Year from "../../../components/Year";
import { useEffect, useState } from "react";
import { AlertCircle, Loader2, Lock, LogIn, Mail, Phone, ShieldCheck } from "lucide-react";
import { useLang } from "../../../lib/i18n";
import { trAdmin } from "../../../lib/admin-i18n";
import { useDomTranslate } from "../../../lib/dom-translate";

export default function AdminLoginPage() {
  const router = useRouter();
  const { lang, setLang } = useLang();
  useDomTranslate(lang, trAdmin);
  const [mode, setMode] = useState<"password" | "otp">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [devOtp, setDevOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/super-admin/login")
      .then((r) => (r.ok ? r.json() : { authed: false }))
      .then((d: { authed?: boolean }) => {
        if (alive && d.authed) {
          setAuthed(true);
          router.replace("/super-admin");
        } else if (alive) {
          setAuthed(false);
        }
      })
      .catch(() => alive && setAuthed(false));
    return () => { alive = false; };
  }, [router]);

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Password is required.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/super-admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Login failed. Please try again.");
        return;
      }
      router.replace("/super-admin");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendOtp() {
    setError(null);
    const digits = phone.replace(/\D/g, "");
    if (digits.length !== 10) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/super-admin/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: `+91${digits}` }),
      });
      const data = (await res.json().catch(() => ({}))) as { otp?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not send OTP.");
        return;
      }
      setDevOtp(data.otp ?? "");
      setOtpSent(true);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const digits = phone.replace(/\D/g, "");
    if (!otp || otp.length !== 6) {
      setError("Enter the 6-digit OTP.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/super-admin/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: `+91${digits}`, otp }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Invalid OTP.");
        return;
      }
      router.replace("/super-admin");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-navy px-4 py-10">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-flame/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[480px] w-[480px] rounded-full bg-blue-600/25 blur-3xl" />
      <button
        type="button"
        onClick={() => setLang(lang === "hi" ? "en" : "hi")}
        className="absolute right-4 top-4 z-10 rounded-lg border border-white/25 px-3 py-1.5 text-xs font-normal text-white/90 transition hover:bg-white/10"
      >
        {lang === "hi" ? "English" : "हिंदी"}
      </button>

      <div className="relative w-full max-w-md">
        <div className="mb-6 text-center">
          <img src="/kaamdaar-icon.png" alt="Kaamdaar" className="mx-auto h-14 w-14 rounded-2xl shadow-lg" />
          <h1 className="mt-4 text-2xl font-normal text-white">Kaamdaar Super Admin</h1>
          <p className="mt-1 text-sm text-slate-400">
            Super Admin access — full platform oversight
          </p>
        </div>

        <div className="mb-4 flex rounded-xl bg-white/10 p-1">
          <button
            type="button"
            onClick={() => { setMode("password"); setError(null); }}
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-normal ${mode === "password" ? "bg-white text-navy" : "text-white"}`}
          >
            Email &amp; password
          </button>
          <button
            type="button"
            onClick={() => { setMode("otp"); setError(null); }}
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-normal ${mode === "otp" ? "bg-white text-navy" : "text-white"}`}
          >
            Phone OTP
          </button>
        </div>

        <form
          onSubmit={mode === "password" ? submitPassword : verifyOtp}
          noValidate
          className="rounded-2xl border border-white/10 bg-white p-7 shadow-[0_30px_60px_-25px_rgba(0,0,0,0.6)]"
        >
          {mode === "password" ? (
            <>
              <label className="block">
                <span className="mb-1.5 block text-sm font-normal text-slate-700">Email address</span>
                <div className="flex items-center rounded-xl border border-slate-200 bg-white transition focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                  <Mail className="ml-3.5 h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => { setError(null); setEmail(e.target.value); }}
                    placeholder="superadmin@kaamdaar.com"
                    className="w-full rounded-r-xl px-3 py-3 text-sm outline-none"
                  />
                </div>
              </label>

              <label className="mt-4 block">
                <span className="mb-1.5 block text-sm font-normal text-slate-700">Password</span>
                <div className="flex items-center rounded-xl border border-slate-200 bg-white transition focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                  <Lock className="ml-3.5 h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => { setError(null); setPassword(e.target.value); }}
                    placeholder="••••••••••"
                    className="w-full rounded-r-xl px-3 py-3 text-sm outline-none"
                  />
                </div>
              </label>
            </>
          ) : (
            <>
              <label className="block">
                <span className="mb-1.5 block text-sm font-normal text-slate-700">Mobile number</span>
                <div className="flex items-center rounded-xl border border-slate-200 bg-white transition focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                  <Phone className="ml-3.5 h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => { setError(null); setPhone(e.target.value); }}
                    placeholder="9876543210"
                    className="w-full rounded-r-xl px-3 py-3 text-sm outline-none"
                  />
                </div>
              </label>
              {otpSent && (
                <label className="mt-4 block">
                  <span className="mb-1.5 block text-sm font-normal text-slate-700">OTP</span>
                  <div className="flex items-center rounded-xl border border-slate-200 bg-white transition focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                    <Lock className="ml-3.5 h-4 w-4 shrink-0 text-slate-400" />
                    <input
                      type="text"
                      value={otp}
                      onChange={(e) => { setError(null); setOtp(e.target.value); }}
                      placeholder="123456"
                      className="w-full rounded-r-xl px-3 py-3 text-sm outline-none"
                    />
                  </div>
                  {devOtp && (
                    <p className="mt-2 text-xs text-emerald-600">Demo OTP: {devOtp}</p>
                  )}
                </label>
              )}
              {!otpSent && (
                <button
                  type="button"
                  disabled={busy || authed === null}
                  onClick={sendOtp}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-flame px-5 py-3 text-sm font-normal text-navy transition hover:bg-flame-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
                  Send OTP
                </button>
              )}
            </>
          )}

          {error && (
            <p className="mt-4 flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-sm font-normal text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" /> {error}
            </p>
          )}

          {mode === "password" && (
            <button
              type="submit"
              disabled={busy || authed === null}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-flame px-5 py-3 text-sm font-normal text-navy transition hover:bg-flame-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              Sign in to Dashboard
            </button>
          )}
          {mode === "otp" && otpSent && (
            <button
              type="submit"
              disabled={busy || authed === null}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-flame px-5 py-3 text-sm font-normal text-navy transition hover:bg-flame-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              Verify &amp; Continue
            </button>
          )}

          <p className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-[11px] leading-4 text-slate-500">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            Use the Super Admin credentials configured securely by the platform owner.
            For access issues, contact your Kaamdaar system administrator.
          </p>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          © <Year /> Kaamdaar · Back to{" "}
          <Link href="/" className="font-normal text-flame-400 hover:underline">
            customer website
          </Link>
        </p>
      </div>
    </div>
  );
}
