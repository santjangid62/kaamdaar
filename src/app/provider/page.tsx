"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  Bell, BriefcaseBusiness, CalendarX, CheckCircle2, Download, IndianRupee, LogOut,
  PlayCircle, Printer, RefreshCw, Search, Send, ShieldCheck, Star, Video, Wallet, XCircle, Smartphone, ExternalLink, FileText, IdCard,
} from "lucide-react";
import { bookingBill } from "../../lib/billing";
import type { Booking, Provider } from "../../lib/types";
import { sendOtp, verifyOtp, resetOtpFlow } from "../../lib/auth-service";
import { useLang } from "../../lib/i18n";
import { trAdmin } from "../../lib/admin-i18n";
import { useDomTranslate } from "../../lib/dom-translate";
import { registerWebPush } from "../../lib/web-push";
import { serverNow, syncServerClock } from "../../lib/store";

type WalletData = { wallet: { balance: number; minimum?: number }; txns: Array<{
  id: string; amount: number; kind: string; note: string; balanceAfter: number; createdAt: number;
}> };

type TopupRequest = { id: string; amount: number; method: string; reference: string; status: string; createdAt: number };

const ACTIVE = ["accepted", "scheduled", "enroute", "arrived", "in_progress", "pending_confirm"];
const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);
const date = (n: number) => n ? new Date(n).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
const dayKey = (n: number) => new Date(n).toDateString();
const hhmmss = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};
const startOfDay = (n: number) => { const day = new Date(n); day.setHours(0, 0, 0, 0); return day.getTime(); };
const normalizePhoneInput = (raw: string) => {
  let digits = raw.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length > 10 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(-10);
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  syncServerClock(body.serverNow);
  return body as T;
}

export default function ProviderPortalPage() {
  const { lang, setLang } = useLang();
  const hi = lang === "hi";
  const L = (en: string, h: string) => (hi ? h : en);
  useDomTranslate(lang, trAdmin);
  const [step, setStep] = useState<"login" | "dashboard">("login");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [shownOtp, setShownOtp] = useState<string | null>(null);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [docPreview, setDocPreview] = useState<{ label: string; url: string } | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [walletData, setWalletData] = useState<WalletData | null>(null);
  const [topupRequests, setTopupRequests] = useState<TopupRequest[]>([]);
  const [topupAmount, setTopupAmount] = useState("");
  const [topupMethod, setTopupMethod] = useState<"upi" | "cash">("upi");
  const [topupRef, setTopupRef] = useState("");
  const [topupBusy, setTopupBusy] = useState(false);
  const [topupMessage, setTopupMessage] = useState("");
  const [tab, setTab] = useState<"overview" | "bookings" | "missed" | "wallet" | "reviews" | "idcard">("overview");
  const [missedPeriod, setMissedPeriod] = useState("today");
  const [missedOutcome, setMissedOutcome] = useState("all");
  const [missedService, setMissedService] = useState("all");
  const [missedSearch, setMissedSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeOfferId, setActiveOfferId] = useState<string | null>(null);
  const [offerClock, setOfferClock] = useState(0);
  // Clock for the missed/rejected counters. It starts at 0 so the prerender
  // stays stable and is filled in after mount, then refreshed every minute.
  const [nowMs, setNowMs] = useState(0);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [locationStatus, setLocationStatus] = useState<"locating" | "live" | "off">("locating");
  const [locationError, setLocationError] = useState("");
  const [classOtp, setClassOtp] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"upi" | "cash">("upi");
  const [paymentReference, setPaymentReference] = useState("");
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const offerAudioRef = useRef<AudioContext | null>(null);
  const seenOffersRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(async (p: Provider) => {
    const [b, w, t] = await Promise.all([
      api<{ bookings: Booking[] }>(`/api/bookings?providerId=${encodeURIComponent(p.id)}`),
      api<WalletData>(`/api/wallets/${encodeURIComponent(p.id)}`),
      api<{ requests: TopupRequest[] }>("/api/wallet-topups"),
    ]);
    setBookings(b.bookings || []);
    setWalletData(w);
    setTopupRequests(t.requests || []);
  }, []);

  const playOfferTone = useCallback(() => {
    const audio = offerAudioRef.current;
    if (!audio || audio.state !== "running") return;
    [880, 660, 880].forEach((frequency, index) => {
      const start = audio.currentTime + index * 0.2;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.17);
    });
  }, []);

  function enableIncomingAlerts() {
    try {
      if (!offerAudioRef.current && typeof window !== "undefined" && window.AudioContext) {
        offerAudioRef.current = new window.AudioContext();
      }
      void offerAudioRef.current?.resume();
      if ("Notification" in window && Notification.permission === "default") {
        void Notification.requestPermission();
      }
      setAlertsEnabled(true);
      setNotice("Incoming request sound enabled. Desktop alerts will appear when browser permission is granted.");
    } catch {
      setError("Browser sound permission could not be enabled. Please check browser settings.");
    }
  }

  const resolveProvider = useCallback(async () => {
    const session = await fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" });
    const sessionData = await session.json().catch(() => ({}));
    if (!session.ok || sessionData.role !== "provider" || !sessionData.phone) {
      throw new Error("Please sign in with your registered provider mobile number.");
    }
    const data = await api<{ provider: Provider | null }>(
      `/api/providers/me?phone=${encodeURIComponent(String(sessionData.phone))}`,
    );
    if (!data.provider) throw new Error("Provider account not found for this paired phone.");
    setProvider(data.provider);
    setStep("dashboard");
    await refresh(data.provider);
    void registerWebPush("/api/providers/device-token", { providerId: data.provider.id });
  }, [refresh]);

  useEffect(() => {
    // Resume a paired session after mount; the update must not run in the effect body.
    const timer = window.setTimeout(() => {
      void resolveProvider().catch(() => {
        // No valid web session yet; show the registered-mobile OTP login form.
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [resolveProvider]);

  useEffect(() => {
    if (step !== "dashboard" || !provider) return;
    const poll = () => void refresh(provider).catch((e) => setError(e.message));
    const timer = window.setInterval(poll, 2500);
    return () => window.clearInterval(timer);
  }, [step, provider, refresh]);

  useEffect(() => {
    if (step !== "dashboard" || !provider) return;
    let stopped = false;
    let inFlight = false;
    let timer: number | undefined;

    const syncLocation = () => {
      if (stopped || inFlight) return;
      if (!("geolocation" in navigator)) {
        setLocationStatus("off");
        setLocationError("This browser does not support location. Use the Provider App to receive offers.");
        return;
      }
      inFlight = true;
      navigator.geolocation.getCurrentPosition(async (position) => {
        try {
          await api("/api/location", {
            method: "POST",
            body: JSON.stringify({
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              accuracy: position.coords.accuracy,
            }),
          });
          if (!stopped) {
            setLocationStatus("live");
            setLocationError("");
          }
        } catch (e) {
          if (!stopped) {
            setLocationStatus("off");
            setLocationError(e instanceof Error ? e.message : "Could not share provider location.");
          }
        } finally {
          inFlight = false;
        }
      }, (geoError) => {
        inFlight = false;
        if (stopped) return;
        setLocationStatus("off");
        setLocationError(geoError.code === geoError.PERMISSION_DENIED
          ? "Location permission is blocked. Allow location for this site to receive offers."
          : geoError.code === geoError.TIMEOUT
            ? "Location request timed out. Checking again shortly."
            : "Current location is not available. Turn on location services.");
      }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
    };

    setLocationStatus("locating");
    setLocationError("");
    syncLocation();
    timer = window.setInterval(syncLocation, 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") syncLocation();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", syncLocation);
    return () => {
      stopped = true;
      if (timer) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", syncLocation);
    };
  }, [step, provider]);

  const incoming = useMemo(() => bookings.filter(b =>
    b.status === "dispatched" &&
    (b.notifiedIds || []).includes(provider?.id || "") &&
    !(b.missedProviderIds || []).includes(provider?.id || "") &&
    !(b.rejectedProviderIds || []).includes(provider?.id || "") &&
    (b.offerExpiresAt ?? ((b.dispatchedAt ?? b.createdAt) + 60_000)) > nowMs
  ), [bookings, provider, nowMs]);
  const active = useMemo(() => bookings.find(b => b.providerId === provider?.id && ACTIVE.includes(b.status) && b.deliveryMode !== "online"), [bookings, provider]);
  const onlineJob = useMemo(() => bookings.find(b =>
    b.providerId === provider?.id &&
    b.deliveryMode === "online" &&
    ["accepted", "in_progress", "pending_confirm", "completed"].includes(b.status) &&
    !(b.status === "completed" && (Boolean(b.paidAt) || b.paymentStatus === "verified"))
  ), [bookings, provider]);
  const activeOffer = incoming.find((booking) => booking.id === activeOfferId) ?? incoming[0] ?? null;
  const currentOfferId = activeOffer?.id ?? null;
  const activeOfferExpiry = activeOffer
    ? activeOffer.offerExpiresAt ?? ((activeOffer.dispatchedAt ?? activeOffer.createdAt) + 60_000)
    : 0;
  const offerSecondsLeft = activeOffer ? Math.max(0, Math.ceil((activeOfferExpiry - offerClock) / 1000)) : 0;

  useEffect(() => {
    // Pick up new offers after the poll lands, outside the effect body.
    const timer = window.setTimeout(() => {
      if (!incoming.length) {
        setActiveOfferId(null);
        return;
      }
      const fresh = incoming.filter((booking) => !seenOffersRef.current.has(booking.id));
      if (!fresh.length) return;
      fresh.forEach((booking) => seenOffersRef.current.add(booking.id));
      setActiveOfferId((current) => current && incoming.some((booking) => booking.id === current) ? current : fresh[0].id);
      if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
        fresh.forEach((booking) => {
          const notification = new Notification("New Kaamdaar service request", {
            body: `${booking.serviceName} · ${booking.address?.label || booking.address?.line1 || "Jaipur"}`,
            tag: `kaamdaar-offer-${booking.id}`,
          });
          notification.onclick = () => {
            window.focus();
            setActiveOfferId(booking.id);
            notification.close();
          };
        });
      }
      if (alertsEnabled) playOfferTone();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [incoming, alertsEnabled, playOfferTone]);

  useEffect(() => {
    if (!currentOfferId) return;
    const timer = window.setInterval(() => setOfferClock(serverNow()), 1000);
    return () => window.clearInterval(timer);
  }, [currentOfferId]);

  useEffect(() => {
    const tick = () => setNowMs(serverNow());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!currentOfferId || !alertsEnabled) return;
    playOfferTone();
    const timer = window.setInterval(playOfferTone, 3500);
    return () => window.clearInterval(timer);
  }, [currentOfferId, alertsEnabled, playOfferTone]);
  const completed = useMemo(() => bookings.filter(b => b.providerId === provider?.id && b.status === "completed"), [bookings, provider]);
  const paymentVerifyJobs = useMemo(() => bookings.filter(b =>
    b.providerId === provider?.id && b.status === "completed" && !b.paidAt &&
    b.paymentStatus === "reported"
  ), [bookings, provider]);
  const paymentReadyJobs = useMemo(() => bookings.filter(b =>
    b.providerId === provider?.id && b.status === "completed" && !b.paidAt &&
    b.paymentStatus !== "reported" && b.paymentStatus !== "disputed" && Boolean(b.paymentMethod)
  ), [bookings, provider]);
  const earnings = completed.filter(b => b.paymentStatus === "verified" || b.paidAt).reduce((sum, b) => sum + (b.amount || 0) - (b.commission || 0), 0);
  const reviews = provider?.reviews || [];
  const minimumWallet = walletData?.wallet.minimum ?? 0;
  const lowBalance = Boolean(walletData && minimumWallet > 0 && walletData.wallet.balance < minimumWallet);
  const missedRecords = useMemo(() => bookings
    .map((booking) => {
      const history = (booking.providerOfferHistory ?? []).find((row) => row.providerId === (provider?.id || ""));
      const outcome = history?.outcome ??
        ((booking.missedProviderIds ?? []).includes(provider?.id || "") ? "missed" :
          (booking.rejectedProviderIds ?? []).includes(provider?.id || "") ? "rejected" : null);
      return outcome ? { booking, outcome, at: history?.at ?? booking.createdAt } : null;
    })
    .filter((row): row is { booking: Booking; outcome: "missed" | "rejected"; at: number } => row !== null),
    [bookings, provider]);
  const todayLabel = dayKey(nowMs);
  const missedToday = missedRecords.filter((r) => r.outcome === "missed" &&
    dayKey(r.at) === todayLabel).length;
  const missedWeek = missedRecords.filter((r) => r.outcome === "missed" &&
    r.at >= nowMs - 7 * 24 * 60 * 60 * 1000).length;
  const missedMonth = missedRecords.filter((r) => r.outcome === "missed" &&
    r.at >= nowMs - 30 * 24 * 60 * 60 * 1000).length;
  const rejectedToday = missedRecords.filter((r) => r.outcome === "rejected" &&
    dayKey(r.at) === todayLabel).length;
  const filteredMissedRecords = missedRecords.filter(({ booking, outcome, at }) => {
    const todayStart = startOfDay(nowMs);
    const from = missedPeriod === "today" ? todayStart
      : missedPeriod === "yesterday" ? startOfDay(nowMs - 86400000)
      : missedPeriod === "7days" ? nowMs - 7 * 86400000
      : missedPeriod === "30days" ? nowMs - 30 * 86400000 : 0;
    const before = missedPeriod === "yesterday" ? todayStart : Number.POSITIVE_INFINITY;
    const periodOk = at >= from && at < before;
    const outcomeOk = missedOutcome === "all" || outcome === missedOutcome;
    const serviceOk = missedService === "all" || booking.serviceName === missedService;
    const q = missedSearch.trim().toLowerCase();
    const searchOk = !q || [booking.id, booking.serviceName, booking.phone, booking.address?.label, booking.address?.line1]
      .some((value) => String(value ?? "").toLowerCase().includes(q));
    return periodOk && outcomeOk && serviceOk && searchOk;
  });

  async function requestProviderOtp(e: React.FormEvent) {
    e.preventDefault(); setError(""); setBusy(true);
    const digits = phone.replace(/\D/g, "");
    const normalized = digits.length === 10 && /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : "";
    if (!normalized) { setError("Valid 10-digit Indian mobile number enter karein."); setBusy(false); return; }
    try {
      // Check DB first: only registered providers get an OTP.
      const check = await fetch(`/api/providers/exists?phone=${encodeURIComponent(normalized)}`, { cache: "no-store" });
      const data = await check.json().catch(() => ({}));
      if (!data.exists) {
        setError("You are not Registered with Kaamdaar as Provider");
        setBusy(false);
        return;
      }
      const otp = await sendOtp(normalized, "provider"); if (otp) setShownOtp(otp); setOtpSent(true); setNotice("OTP sent. Please verify to continue.");
    }
    catch (e) { setError(e instanceof Error ? e.message : "Firebase OTP send failed."); }
    finally { setBusy(false); }
  }

  async function verifyProviderCode(e: React.FormEvent) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const normalized = `+91${normalizePhoneInput(phone)}`;
      await verifyOtp(normalized, otp.trim(), "provider");
      await resolveProvider();
      setOtp(""); setOtpSent(false); setNotice("Provider login successful.");
    } catch (e) { setError(e instanceof Error ? e.message : "OTP verification failed."); }
    finally { setBusy(false); }
  }

  function backToPhone() { resetOtpFlow(); setPhone((current) => normalizePhoneInput(current)); setOtp(""); setOtpSent(false); setError(""); setNotice(""); }

  async function respondToOffer(booking: Booking, accept: boolean) {
    if (!provider) return;
    setBusy(true); setError(""); setNotice("");
    try {
      let patch: Record<string, unknown>;
      if (accept) {
        if (booking.deliveryMode === "online") {
          patch = { status: "accepted", providerId: provider.id };
        } else {
          if (!navigator.geolocation) {
            throw new Error("Is device/browser mein location support nahi hai. Booking accept karne ke liye Provider App use karein.");
          }
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, (geoError) => {
              const message = geoError.code === geoError.PERMISSION_DENIED
                ? "Location permission allow karein, phir booking accept karein."
                : geoError.code === geoError.TIMEOUT
                  ? "Location milne mein der hui. Dobara try karein."
                  : "Current location nahi mil saki. Location/GPS on karke dobara try karein.";
              reject(new Error(message));
            }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
          });
          patch = {
            status: "accepted",
            providerId: provider.id,
            providerAcceptPoint: {
              lat: position.coords.latitude,
              lng: position.coords.longitude,
              accuracy: position.coords.accuracy,
            },
          };
        }
      } else {
        patch = { withdrawNotify: provider.id };
      }
      await api(`/api/bookings/${encodeURIComponent(booking.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ patch }),
      });
      await refresh(provider);
      setNotice(accept
        ? (booking.deliveryMode === "online"
            ? "Online class booking accepted. Isi web dashboard se class start karein."
            : "Booking accepted. Ab aage ka poora workflow Provider App mein complete karein.")
        : "Booking declined. Yeh offer aapke web inbox se hata diya gaya hai.");
    } catch (e) { setError(e instanceof Error ? e.message : "Booking update failed."); }
    finally { setBusy(false); }
  }

  async function submitTopup(e: React.FormEvent) {
    e.preventDefault();
    if (!provider) return;
    setTopupBusy(true); setError(""); setTopupMessage("");
    try {
      await api<{ request: TopupRequest }>("/api/wallet-topups", {
        method: "POST",
        body: JSON.stringify({ amount: Number(topupAmount), method: topupMethod, reference: topupRef.trim() }),
      });
      setTopupMessage("Top-up request bhej di. Admin payment check karke approve karega, phir balance update hoga.");
      setTopupAmount(""); setTopupRef("");
      await refresh(provider);
    } catch (err) { setError(err instanceof Error ? err.message : "Top-up request failed."); }
    finally { setTopupBusy(false); }
  }

  async function updateWorkflowBooking(booking: Booking, patch: Record<string, unknown>, completionOtp?: string) {
    if (!provider) return;
    setWorkflowBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/bookings/${encodeURIComponent(booking.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ patch, ...(completionOtp ? { completionOtp } : {}) }),
      });
      setClassOtp("");
      await refresh(provider);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Booking update failed.");
    } finally {
      setWorkflowBusy(false);
    }
  }

  async function downloadInvoice(bookingId: string) {
    setInvoiceBusy(true); setError("");
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/invoice`, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(data.error || "Invoice is not available yet");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `Kaamdaar-Invoice-${bookingId}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invoice download failed.");
    } finally {
      setInvoiceBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/session", { method: "DELETE", credentials: "same-origin" });
    setProvider(null); setBookings([]); setWalletData(null); setStep("login"); setOtp(""); setOtpSent(false); setTab("overview");
  }

  if (step !== "dashboard" || !provider) {
    return <main className="flex min-h-screen items-center justify-center bg-navy px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-3 flex justify-end">
          <button type="button" onClick={() => setLang(hi ? "en" : "hi")} className="rounded-lg border border-white/25 px-2.5 py-1.5 text-xs font-normal text-white/85 hover:bg-white/10">{hi ? "English" : "हिंदी"}</button>
        </div>
        <div className="mb-9 flex justify-center">
          <Image
            src="/kaamdaar-logo-white.png"
            alt="Kaamdaar"
            width={220}
            height={76}
            priority
            className="h-auto w-52 object-contain"
          />
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
          {!otpSent ? (
            <form onSubmit={requestProviderOtp} className="space-y-5">
              <div className="text-sm leading-6 text-slate-600">{L("Enter the mobile number registered with your Kaamdaar Provider account. The Provider Dashboard opens after OTP verification.", "अपने Kaamdaar प्रोफेशनल अकाउंट में रजिस्टर्ड मोबाइल नंबर डालें। OTP सत्यापन के बाद प्रोफेशनल डैशबोर्ड खुलेगा।")}</div>
              <label className="block text-sm font-normal text-slate-800">{L("Registered mobile number", "रजिस्टर्ड मोबाइल नंबर")}
                <div className="mt-2 flex items-stretch overflow-hidden rounded-xl border border-slate-200">
                  <span className="grid place-items-center bg-slate-50 px-4 text-base font-normal text-slate-700">+91</span>
                  <input value={phone} onChange={e=>setPhone(normalizePhoneInput(e.target.value))} onBlur={e=>setPhone(normalizePhoneInput(e.target.value))} inputMode="numeric" autoComplete="tel-national" type="tel" pattern="[6-9][0-9]{9}" maxLength={10} minLength={10} required placeholder={L("10-digit mobile number", "10 अंकों का मोबाइल नंबर")} className="w-full border-0 p-3.5 text-center text-xl tracking-wider outline-none focus:border-orange-500" />
                </div>
              </label>
              <button disabled={busy || !/^[6-9]\d{9}$/.test(phone)} className="w-full rounded-xl bg-flame p-3.5 font-normal text-navy disabled:opacity-50">{busy?L("Sending OTP…","OTP भेजा जा रहा है…"):L("Send OTP","OTP भेजें")}</button>
            </form>
          ) : (
            <form onSubmit={verifyProviderCode} className="space-y-5">
              <p className="text-sm text-slate-600">{L("OTP sent to", "OTP भेजा गया:")} <strong>+91{phone}</strong></p>
              <label className="block text-sm font-normal text-slate-800">{L("6-digit OTP", "6 अंकों का OTP")}
                <input value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={6} placeholder="••••••" className="mt-2 w-full rounded-xl border border-slate-200 p-3.5 text-center text-2xl tracking-[0.5em] outline-none focus:border-orange-500" />
              </label>
              <button disabled={busy || otp.length!==6} className="w-full rounded-xl bg-flame p-3.5 font-normal text-navy disabled:opacity-50">{busy?L("Verifying…","सत्यापन हो रहा है…"):L("Verify OTP & Login","OTP सत्यापित करें और लॉगिन करें")}</button>
              <button type="button" onClick={backToPhone} className="w-full rounded-xl border p-3 text-sm font-normal text-slate-600">{L("Change mobile number", "मोबाइल नंबर बदलें")}</button>
            </form>
          )}
          {shownOtp && otpSent && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-normal text-amber-700">Use OTP {shownOtp} to sign in.</p>}
          {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        </div>
      </div>
    </main>;
  }

  const nav = [
    ["overview",L("Overview","अवलोकन")],["bookings",L("Bookings","बुकिंग")],["missed",L("Missed Bookings","छूटी बुकिंग")],["wallet",L("Wallet & Payments","वॉलेट और भुगतान")],["reviews",L("Reviews","समीक्षाएँ")],["idcard",L("ID Card & QR","ID कार्ड और QR")],
  ] as const;

  return <main className="min-h-screen bg-slate-100 text-slate-900">
    {activeOffer && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" role="dialog" aria-modal="true" aria-labelledby="incoming-offer-title">
      <article className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-xs font-normal uppercase tracking-widest text-orange-600">Kaamdaar · Incoming request</p><h2 id="incoming-offer-title" className="mt-1 text-2xl font-normal text-slate-900">New service request</h2></div>
          <span className={`rounded-full px-3 py-2 text-sm font-normal tabular-nums ${offerSecondsLeft <= 10 ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-800"}`}>{offerSecondsLeft > 0 ? `${offerSecondsLeft}s left` : "Expired"}</span>
        </div>
        <div className="mt-5 rounded-2xl bg-slate-50 p-4">
          <h3 className="text-xl font-normal">{activeOffer.serviceName}</h3>
          <p className="mt-2 text-sm text-slate-600">{activeOffer.address?.label || activeOffer.address?.line1 || "Jaipur"}</p>
          <p className="mt-1 text-sm text-slate-500">{activeOffer.date} · {activeOffer.slot}</p>
          <p className="mt-3 text-3xl font-normal text-slate-900">{money(activeOffer.amount)}</p>
          {activeOffer.deliveryMode === "online" && <p className="mt-2 rounded-lg bg-indigo-50 p-2 text-xs text-indigo-800">Online class{activeOffer.notes ? ` · Topic: ${activeOffer.notes}` : ""} — accept ke baad class isi web dashboard se start karein.</p>}
          <p className="mt-2 text-xs text-slate-500">Please accept or reject before this offer expires.</p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button disabled={busy || offerSecondsLeft <= 0} onClick={() => void respondToOffer(activeOffer, true)} className="flex items-center justify-center gap-2 rounded-xl bg-flame p-3.5 font-normal text-navy disabled:cursor-not-allowed disabled:opacity-40"><CheckCircle2 size={18}/> Accept</button>
          <button disabled={busy || offerSecondsLeft <= 0} onClick={() => void respondToOffer(activeOffer, false)} className="flex items-center justify-center gap-2 rounded-xl border border-red-200 p-3.5 font-normal text-red-700 disabled:cursor-not-allowed disabled:opacity-40"><XCircle size={18}/> Reject</button>
        </div>
        <p className="mt-4 text-center text-xs text-slate-400">If another device accepts first, this request will close automatically.</p>
      </article>
    </div>}
    <header className="sticky top-0 z-20 border-b bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4">
        <div className="flex items-center gap-3">{provider.profilePhoto ? <img src={provider.profilePhoto} alt={provider.name} className="h-12 w-12 rounded-full object-cover ring-2 ring-orange-200" /> : <div className="rounded-xl bg-orange-100 p-2 text-orange-600"><BriefcaseBusiness/></div>}<div><p className="text-xs font-normal uppercase tracking-widest text-orange-600">Kaamdaar Pro</p><h1 className="font-normal">{provider.name}</h1><p className="text-xs text-slate-500">{provider.phone} · {provider.city}</p></div></div>
        <div className="flex items-center gap-2"><span className={`inline-flex rounded-full px-3 py-1 text-xs font-normal ${locationStatus === "live" ? "bg-green-50 text-green-700" : locationStatus === "off" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}><span className="mr-1">●</span> {locationStatus === "live" ? L("Location live","लोकेशन लाइव") : locationStatus === "off" ? L("Location off","लोकेशन बंद") : L("Finding location…","लोकेशन ढूँढ रहे हैं…")}</span><button onClick={enableIncomingAlerts} className={`rounded-xl border px-3 py-2 text-xs font-normal ${alertsEnabled ? "border-green-200 bg-green-50 text-green-700" : "border-orange-200 bg-orange-50 text-orange-700"}`} title={L("Enable request sound and desktop notifications","अनुरोध की आवाज़ और डेस्कटॉप सूचनाएँ चालू करें")}>{alertsEnabled ? L("Alerts enabled","सूचनाएँ चालू") : L("Enable alerts","सूचनाएँ चालू करें")}</button><button onClick={() => setLang(hi ? "en" : "hi")} className="rounded-xl border px-3 py-2 text-xs font-normal" title={L("Change language","भाषा बदलें")}>{hi ? "English" : "हिंदी"}</button><button onClick={()=>void refresh(provider)} className="rounded-xl border p-2" title={L("Refresh","रीफ़्रेश करें")}><RefreshCw size={18}/></button><button onClick={()=>void logout()} className="rounded-xl border p-2" title={L("Logout","लॉग आउट")}><LogOut size={18}/></button></div>
      </div>
    </header>
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[220px_1fr]">
      <aside className="h-fit rounded-2xl bg-white p-3 shadow-sm"><nav className="grid grid-cols-2 gap-2 lg:grid-cols-1">{nav.map(([id,label])=><button key={id} onClick={()=>setTab(id)} className={`rounded-xl px-4 py-3 text-left text-sm font-normal ${tab===id?"bg-slate-900 text-white":"text-slate-600 hover:bg-slate-100"}`}>{label}</button>)}</nav><div className="mt-4 rounded-xl bg-orange-50 p-3 text-xs leading-5 text-orange-900">{L("On-site booking work happens in the Provider App. The full online class flow — accept, start class, complete, OTP, payment report and invoice — is available on this web dashboard.", "ऑन-साइट बुकिंग का काम प्रोफेशनल ऐप में होता है। ऑनलाइन क्लास का पूरा प्रवाह — स्वीकार, क्लास शुरू, पूरा करना, OTP, भुगतान रिपोर्ट और इनवॉइस — इसी वेब डैशबोर्ड से हो सकता है।")}</div></aside>
      <section className="min-w-0 space-y-6">
        {locationStatus === "off" && locationError && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{locationError}</div>}
        {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
        {lowBalance && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><p className="font-normal">{L("Wallet balance low", "वॉलेट बैलेंस कम है")}</p><p className="mt-1">Aapka balance minimum {money(minimumWallet)} se kam hai. Jab tak top-up approve nahi hota, aapko naye service requests nahi milenge. Wallet tab se top-up request bhejein.</p></div>}
        {(paymentVerifyJobs.length > 0 || paymentReadyJobs.length > 0) && <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="flex items-center gap-2 font-normal"><Bell size={18}/> Payment notifications</p>
          {paymentVerifyJobs.map(b => <div key={b.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
            <div><p className="font-normal">Customer ne payment kar diya hai — Verify karein</p><p className="text-xs text-amber-800">{b.serviceName} · {money(Number(b.grandTotal ?? b.amount))} · {(b.paymentMethod ?? "").toUpperCase()}{b.paymentReference ? ` · Ref ${b.paymentReference}` : ""}</p></div>
            <button disabled={workflowBusy} onClick={() => { setTab("bookings"); void updateWorkflowBooking(b, { paymentConfirmed: true, paymentMethod: b.paymentMethod, paymentReference: b.paymentReference ?? "" }); }} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-normal text-white disabled:opacity-50"><CheckCircle2 size={14}/> {L("Payment Received — Verify", "भुगतान प्राप्त — सत्यापित करें")}</button>
          </div>)}
          {paymentReadyJobs.map(b => <div key={b.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
            <div><p className="font-normal">Customer ne {(b.paymentMethod ?? "").toUpperCase()} choose kiya hai</p><p className="text-xs text-amber-800">{b.serviceName} · {money(Number(b.grandTotal ?? b.amount))} — payment receive hone par confirm karein.</p></div>
            <button disabled={workflowBusy} onClick={() => { setTab("bookings"); void updateWorkflowBooking(b, { paymentConfirmed: true, paymentMethod: b.paymentMethod }); }} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-normal text-white disabled:opacity-50"><CheckCircle2 size={14}/> {L("Payment Received", "भुगतान प्राप्त")}</button>
          </div>)}
        </div>}
        {(provider.upiQrCode || provider.upiId) && <div className="flex flex-wrap items-center gap-5 rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
          {provider.upiQrCode ? <img src={provider.upiQrCode} alt="Your UPI QR code" className="h-36 w-36 rounded-xl border border-slate-200 bg-white object-contain p-2" /> : null}
          <div className="min-w-0 flex-1">
            <h2 className="font-normal text-slate-900">Your UPI QR Code</h2>
            <p className="mt-1 text-sm text-slate-600">Customer jab booking mein UPI payment choose karega, tab aapka yahi QR aur payable amount usko dikhega. Payment seedha aapke bank/UPI account mein aata hai; Kaamdaar sirf 10% commission (base price par) aapke wallet se debit karta hai.</p>
            {provider.upiId && <p className="mt-2 text-xs font-normal text-slate-700">UPI ID: <span className="break-all">{provider.upiId}</span></p>}
            {!provider.upiQrCode && <p className="mt-2 text-xs text-amber-700">QR upload pending — Admin se apna UPI QR upload karwayein.</p>}
          </div>
        </div>}
        {incoming.length>0 && <div className="rounded-2xl border border-orange-200 bg-orange-50 p-5"><div className="mb-3 flex items-center gap-2 font-normal text-orange-900"><Bell/> New service requests <span className="rounded-full bg-orange-600 px-2 py-0.5 text-xs text-white">{incoming.length}</span></div><div className="grid gap-3 md:grid-cols-2">{incoming.map(b=><article key={b.id} className="rounded-xl bg-white p-4 shadow-sm"><div className="flex items-start justify-between gap-2"><h3 className="font-normal">{b.serviceName}</h3><span className="rounded-full bg-orange-100 px-2 py-1 text-xs font-normal text-orange-700">New</span></div><p className="mt-2 text-sm text-slate-600">{b.address?.label || b.address?.line1 || "Jaipur"} · {b.date} · {b.slot}</p><p className="mt-2 text-lg font-normal">{money(Number(b.grandTotal ?? b.amount))}</p><p className="mt-1 text-xs text-slate-400">Base {money(Number(b.subtotal ?? b.taxableAmount ?? b.amount))} + GST {money(Number(b.totalGst ?? 0))} · Offer expires: {date(b.offerExpiresAt || 0)}</p><div className="mt-4 grid grid-cols-2 gap-2"><button disabled={busy} onClick={()=>void respondToOffer(b,true)} className="flex items-center justify-center gap-2 rounded-lg bg-flame p-2.5 text-sm font-normal text-navy transition hover:bg-flame-400 disabled:opacity-50"><CheckCircle2 size={16}/> Accept</button><button disabled={busy} onClick={()=>void respondToOffer(b,false)} className="flex items-center justify-center gap-2 rounded-lg border border-red-200 p-2.5 text-sm font-normal text-red-700 disabled:opacity-50"><XCircle size={16}/> Reject</button></div></article>)}</div></div>}
        {active && (() => { const bill = bookingBill(active); const running = active.startedAt && (active.status === "in_progress" || active.status === "pending_confirm"); return <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-normal text-blue-900">Booking accepted · Continue in Provider App</p>
              <p className="mt-1 text-sm text-blue-800">{active.serviceName} — {active.status.replaceAll("_"," ")}. Open the Provider App for navigation, arrival, OTP, work completion and payment steps.</p>
            </div>
            {running && <span className="rounded-full bg-white px-3 py-1.5 font-mono text-base font-normal text-green-700 tabular-nums">⏱ {hhmmss(nowMs - active.startedAt!)}</span>}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 rounded-xl bg-white/70 p-3 text-xs text-slate-600">
            <span>Base: <b className="text-slate-900">{money(bill.taxableAmount)}</b></span>
            <span>GST (5%): <b className="text-slate-900">{money(bill.totalGst)}</b></span>
            <span>Total amount: <b className="text-slate-900">{money(bill.grandTotal)}</b></span>
            <span>Commission (10% of base): <b className="text-red-600">−{money(active.commission || 0)}</b></span>
            <span>You get: <b className="text-emerald-700">{money(Math.max(0, bill.grandTotal - Number(active.commission || 0)))}</b></span>
          </div>
        </div>; })()}
        {onlineJob && <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 font-normal text-indigo-950"><Video size={18}/> Online class · {onlineJob.serviceName}</p>
              <p className="mt-1 text-sm text-indigo-800">Booking {onlineJob.id} · {onlineJob.status.replaceAll("_", " ")} · {onlineJob.date} · {onlineJob.slot}</p>
              <p className="mt-1 text-xs text-indigo-700">Customer: {onlineJob.phone || "—"} · Amount {money(onlineJob.amount)}</p>
              {(() => { const bill = bookingBill(onlineJob); return <p className="mt-1 text-xs text-indigo-700">Base {money(bill.taxableAmount)} + GST {money(bill.totalGst)} = Total {money(bill.grandTotal)} · Commission {money(onlineJob.commission || 0)}</p>; })()}
              {onlineJob.startedAt && ["in_progress", "pending_confirm"].includes(onlineJob.status) && <p className="mt-1 text-sm font-normal text-green-700">⏱ Work timer: {hhmmss(nowMs - onlineJob.startedAt)}</p>}
              {onlineJob.notes && <p className="mt-2 rounded-lg bg-white/70 p-2 text-xs text-indigo-900">Topic / note: {onlineJob.notes}</p>}
            </div>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-normal text-indigo-800">{onlineJob.status.replaceAll("_", " ")}</span>
          </div>
          <div className="mt-4">
            {onlineJob.status === "accepted" && <div>
              <p className="text-sm text-indigo-900">Class accept ho gayi hai. Jab student ready ho, online class start karein. Customer ko aapke dashboard se connect/class details milenge.</p>
              <button disabled={workflowBusy} onClick={() => void updateWorkflowBooking(onlineJob, { status: "in_progress" })} className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 font-normal text-white disabled:opacity-50"><PlayCircle size={18}/> {workflowBusy ? "Starting…" : "Start online class"}</button>
            </div>}
            {onlineJob.status === "in_progress" && <div>
              <p className="text-sm text-indigo-900">Class chal rahi hai. Topic complete hone par class complete mark karein; customer ke app/web par completion OTP aayega.</p>
              <button disabled={workflowBusy} onClick={() => void updateWorkflowBooking(onlineJob, { status: "pending_confirm" })} className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl bg-flame px-4 py-3 font-normal text-navy disabled:opacity-50"><CheckCircle2 size={18}/> {workflowBusy ? "Saving…" : "Mark class complete"}</button>
            </div>}
            {onlineJob.status === "pending_confirm" && <div>
              <p className="text-sm text-indigo-900">Customer ke app/web par 6-digit completion OTP dikh raha hai. Woh OTP yahan enter karein.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input value={classOtp} onChange={e => setClassOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder="6-digit OTP" className="w-44 rounded-xl border bg-white p-3 text-center text-lg tracking-[0.3em] outline-none" />
                <button disabled={workflowBusy || classOtp.length !== 6} onClick={() => void updateWorkflowBooking(onlineJob, { status: "completed" }, classOtp)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 font-normal text-white disabled:opacity-50"><ShieldCheck size={18}/> {workflowBusy ? "Verifying…" : "Verify OTP & complete"}</button>
              </div>
            </div>}
            {onlineJob.status === "completed" && (onlineJob.paymentStatus === "verified" || onlineJob.paidAt) && <div>
              <p className="text-sm text-emerald-800">Payment receive confirm ho gaya — auto verified. Invoice customer aur aapke liye ready hai.</p>
              <button disabled={invoiceBusy} onClick={() => void downloadInvoice(onlineJob.id)} className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-normal text-white disabled:opacity-50"><Download size={18}/> {invoiceBusy ? "Preparing…" : "Download invoice"}</button>
            </div>}
            {onlineJob.status === "completed" && !(onlineJob.paymentStatus === "verified" || onlineJob.paidAt) && onlineJob.paymentStatus === "reported" && onlineJob.paymentReportedBy === onlineJob.userId && <div>
              <p className="text-sm font-normal text-indigo-900">Customer ne {String(onlineJob.paymentMethod ?? "").toUpperCase()} se payment kar diya hai — Verify karein ki payment receive ho gaya.</p>
              {onlineJob.paymentReference && <p className="mt-1 text-xs text-indigo-700">Reference: {onlineJob.paymentReference}</p>}
              <button disabled={workflowBusy} onClick={() => void updateWorkflowBooking(onlineJob, { paymentConfirmed: true, paymentMethod: onlineJob.paymentMethod, paymentReference: onlineJob.paymentReference ?? "" })} className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-normal text-white disabled:opacity-50"><CheckCircle2 size={18}/> {workflowBusy ? "Verifying…" : "Payment Received — Verify"}</button>
            </div>}
            {onlineJob.status === "completed" && !(onlineJob.paymentStatus === "verified" || onlineJob.paidAt) && onlineJob.paymentStatus === "reported" && onlineJob.paymentReportedBy !== onlineJob.userId && <div>
              <p className="text-sm text-indigo-900">Payment report bhej di gayi hai. Admin verification pending hai.</p>
            </div>}
            {onlineJob.status === "completed" && !(onlineJob.paymentStatus === "verified" || onlineJob.paidAt) && onlineJob.paymentStatus !== "reported" && <div>
              <p className="text-sm text-indigo-900">Class complete ho gayi. Customer se payment receive karke confirm karein — payment turant auto-verify ho jayega aur invoice generate hogi.</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-[140px_1fr_auto]">
                <select value={onlineJob.paymentMethod ?? paymentMethod} onChange={e => setPaymentMethod(e.target.value as "upi" | "cash")} className="rounded-xl border bg-white p-3 text-sm" disabled={Boolean(onlineJob.paymentMethod)}>
                  <option value="upi">UPI</option><option value="cash">Cash</option>
                </select>
                <input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder={onlineJob.paymentMethod === "upi" ? "UPI transaction / reference ID (optional)" : "Receipt reference (optional)"} className="rounded-xl border bg-white p-3 text-sm outline-none" />
                <button disabled={workflowBusy} onClick={() => void updateWorkflowBooking(onlineJob, { paymentConfirmed: true, paymentMethod: onlineJob.paymentMethod ?? paymentMethod, paymentReference: paymentReference.trim() || (onlineJob.paymentReference ?? "") })} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 font-normal text-white disabled:opacity-50"><Send size={16}/> {workflowBusy ? "Confirming…" : "Payment Received"}</button>
              </div>
            </div>}
          </div>
        </div>}
        {tab==="overview" && <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[[<IndianRupee key="i"/>, "Net earnings", money(earnings)],[<BriefcaseBusiness key="b"/>, "Completed jobs", String(completed.length)],[<Wallet key="w"/>, "Wallet balance", money(walletData?.wallet.balance || 0)],[<Star key="s"/>, "Rating", `${provider.rating || 0} / 5`]].map(([icon,label,value],i)=><div key={i} className="rounded-2xl bg-white p-5 shadow-sm"><div className="mb-3 text-orange-600">{icon}</div><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-normal">{value}</p></div>)}
          </div>
          <div className="grid gap-4 xl:grid-cols-2"><div className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="mb-4 font-normal">Recent bookings</h2>{bookings.slice(0,5).map(b=><div key={b.id} className="flex justify-between gap-3 border-t py-3 text-sm"><span><b>{b.serviceName}</b><span className="block text-xs text-slate-400">{date(b.createdAt)}</span></span><span className="text-right font-normal">{b.status.replaceAll("_"," ")}<span className="block">{money(b.amount)}</span></span></div>)}{bookings.length===0&&<p className="text-sm text-slate-400">No bookings yet.</p>}</div><div className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="mb-4 font-normal">Provider profile · View only</h2><dl className="grid grid-cols-2 gap-4 text-sm">{[["Name",provider.name],["Mobile",provider.phone||"—"],["Service areas",provider.city],["Experience",`${provider.experience||0} years`],["Verified",provider.verified?"Yes":"Pending"],["Services",(provider.services||[]).join(", ")||"—"]].map(([k,v])=><div key={k}><dt className="text-slate-400">{k}</dt><dd className="mt-1 font-normal">{v}</dd></div>)}</dl><div className="mt-5 border-t pt-4"><h3 className="mb-1 font-normal">My documents</h3><p className="mb-3 text-xs text-slate-500">Uploaded by Kaamdaar Admin. Tap View to open a document.</p><div className="grid gap-2 sm:grid-cols-2">{([["Aadhaar card", provider.docAadhaar],["Driving licence", provider.docDrivingLicence],["Police verification certificate", provider.docPoliceVerification],["Address proof", provider.docAddressProof]] as const).map(([label, url]) => <div key={label} className="overflow-hidden rounded-xl border border-slate-200 text-sm">{url ? <button type="button" onClick={() => setDocPreview({ label, url })} className="block w-full text-left"><div className="aspect-[4/3] w-full bg-slate-100">{url.match(/\.(png|jpe?g|webp|gif)$/i) ? <img src={url} alt={label} className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-slate-400"><FileText size={36}/></div>}</div><div className="flex items-center justify-between gap-3 px-3 py-2.5"><span className="font-normal">{label}</span><span className="inline-flex shrink-0 items-center gap-1 font-normal text-orange-600"><ExternalLink size={14}/> View</span></div></button> : <div className="flex items-center justify-between gap-3 px-3 py-2.5"><span className="font-normal">{label}</span><span className="shrink-0 text-xs text-slate-400">Not uploaded</span></div>}</div>)}</div></div></div></div>
        </>}
        {tab==="bookings" && <div className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="mb-4 text-lg font-normal">All bookings</h2>{bookings.map(b=>{ const bill = bookingBill(b); const running = b.startedAt && (b.status === "in_progress" || b.status === "pending_confirm"); return <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-4"><div><p className="font-normal">{b.serviceName} {b.deliveryMode === "online" && <span className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700">Online</span>}</p><p className="text-xs text-slate-500">{date(b.createdAt)} · {b.deliveryMode === "online" ? "Online class" : (b.address?.label || b.address?.line1 || "Jaipur")}</p><p className="mt-1 text-xs text-slate-600">Base {money(bill.taxableAmount)} + GST {money(bill.totalGst)} = <b className="text-slate-900">Total {money(bill.grandTotal)}</b>{b.providerId === provider?.id ? ` · Commission −${money(b.commission || 0)} · You get ${money(Math.max(0, bill.grandTotal - Number(b.commission || 0)))}` : ""}</p>{b.paymentMethod && <p className="mt-0.5 text-[11px] text-slate-500">Payment: {b.paymentMethod.toUpperCase()}{b.paymentReference ? ` · Ref ${b.paymentReference}` : ""} · {b.paymentStatus || "unpaid"}</p>}</div><div className="text-right"><p className="font-normal">{money(Number(b.grandTotal ?? b.amount))}</p><p className="text-xs capitalize text-slate-500">{b.status.replaceAll("_"," ")}</p>{running && <p className="mt-1 font-mono text-xs font-normal text-green-700">⏱ {hhmmss(nowMs - b.startedAt!)}</p>}{b.status === "completed" && b.providerId === provider?.id && !(b.paidAt || b.paymentStatus === "verified") && b.paymentStatus === "reported" && <button disabled={workflowBusy} onClick={()=>void updateWorkflowBooking(b, { paymentConfirmed: true, paymentMethod: b.paymentMethod, paymentReference: b.paymentReference ?? "" })} className="mt-2 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-normal text-white disabled:opacity-50"><CheckCircle2 size={13}/> Payment Received — Verify</button>}{b.status === "completed" && b.providerId === provider?.id && !(b.paidAt || b.paymentStatus === "verified") && b.paymentStatus !== "reported" && b.paymentStatus !== "disputed" && Boolean(b.paymentMethod) && <button disabled={workflowBusy} onClick={()=>void updateWorkflowBooking(b, { paymentConfirmed: true, paymentMethod: b.paymentMethod })} className="mt-2 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-normal text-white disabled:opacity-50"><CheckCircle2 size={13}/> Payment Received</button>}{b.status === "completed" && b.providerId === provider?.id && (b.paidAt || b.paymentStatus === "verified") && <button disabled={invoiceBusy} onClick={()=>void downloadInvoice(b.id)} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-normal text-emerald-700 disabled:opacity-50"><Download size={13}/> Invoice</button>}</div></div>; })}{bookings.length===0&&<p className="text-sm text-slate-400">No bookings found.</p>}</div>}
        {tab==="missed" && <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Missed today", missedToday, "bg-red-50 text-red-700"],
              ["Missed · 7 days", missedWeek, "bg-orange-50 text-orange-700"],
              ["Missed · 30 days", missedMonth, "bg-slate-100 text-slate-800"],
              ["Cancelled by Provider · Today", rejectedToday, "bg-amber-50 text-amber-700"],
            ].map(([label, value, style]) => <div key={String(label)} className={`rounded-2xl p-4 shadow-sm ${style}`}>
              <p className="text-xs font-normal">{label}</p><p className="mt-1 text-2xl font-normal">{value}</p>
            </div>)}
          </div>
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2"><CalendarX className="text-orange-600"/><h2 className="text-lg font-normal">Cancelled by Provider &amp; Missed</h2></div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <select value={missedPeriod} onChange={e=>setMissedPeriod(e.target.value)} className="rounded-xl border p-3 text-sm">
                <option value="today">Today</option><option value="yesterday">Yesterday</option><option value="7days">Last 7 days</option><option value="30days">Last 30 days</option><option value="all">All time</option>
              </select>
              <select value={missedOutcome} onChange={e=>setMissedOutcome(e.target.value)} className="rounded-xl border p-3 text-sm">
                <option value="all">All outcomes</option><option value="missed">Missed (no response)</option><option value="rejected">Cancelled by Provider</option>
              </select>
              <select value={missedService} onChange={e=>setMissedService(e.target.value)} className="rounded-xl border p-3 text-sm">
                <option value="all">All services</option>{Array.from(new Set(missedRecords.map(r=>r.booking.serviceName))).sort().map(name=><option key={name} value={name}>{name}</option>)}
              </select>
              <div className="flex items-center gap-2 rounded-xl border px-3"><Search size={16} className="text-slate-400"/><input value={missedSearch} onChange={e=>setMissedSearch(e.target.value)} placeholder="Booking ID, service, mobile…" className="min-w-0 flex-1 py-3 text-sm outline-none"/></div>
            </div>
            <div className="mt-4 space-y-3">
              {filteredMissedRecords.map(({booking,outcome,at})=><article key={booking.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
                <div className="min-w-0"><p className="font-normal">{booking.serviceName}</p><p className="mt-1 text-xs text-slate-500">{booking.id} · {date(at)}</p><p className="mt-1 text-xs text-slate-500">{booking.address?.label || booking.address?.line1 || "Jaipur"} · {booking.phone || "Customer"}</p></div>
                <div className="text-right"><span className={`rounded-full px-3 py-1 text-xs font-normal ${outcome==="missed"?"bg-red-50 text-red-700":"bg-amber-50 text-amber-700"}`}>{outcome==="missed"?"Missed · 40 sec timeout":"Cancelled by Provider"}</span><p className="mt-2 font-normal">{money(booking.amount)}</p></div>
              </article>)}
              {filteredMissedRecords.length===0 && <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">Selected filters ke liye koi missed booking nahi mili.</p>}
            </div>
          </div>
        </div>}
        {tab==="wallet" && <div className="space-y-4">
          <div className={`rounded-2xl p-6 text-white ${lowBalance ? "bg-red-900" : "bg-slate-900"}`}>
            <p className="text-sm text-slate-200">Available wallet balance</p>
            <p className="mt-2 text-4xl font-normal">{money(walletData?.wallet.balance || 0)}</p>
            <p className="mt-3 text-xs text-slate-200">Minimum required balance: <b>{money(minimumWallet)}</b>. {lowBalance ? `Aapko ${money(Math.max(0, minimumWallet - (walletData?.wallet.balance || 0)))} aur chahiye.` : "Aap naye service requests receive kar sakte hain."}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-normal">Request a wallet top-up</h2>
            <p className="mt-1 text-sm text-slate-500">Payment UPI ya cash se karein, phir yahan request bhejein. Admin payment check karke approve karega, tab balance badhega.</p>
            <form onSubmit={submitTopup} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-normal text-slate-700">Amount (₹)
                <input type="number" min={100} max={100000} step={50} required value={topupAmount} onChange={e=>setTopupAmount(e.target.value)} placeholder="1000" className="mt-1 w-full rounded-xl border p-3 font-normal"/>
              </label>
              <label className="text-sm font-normal text-slate-700">Payment method
                <select value={topupMethod} onChange={e=>setTopupMethod(e.target.value as "upi" | "cash")} className="mt-1 w-full rounded-xl border p-3 font-normal">
                  <option value="upi">UPI</option><option value="cash">Cash</option>
                </select>
              </label>
              <label className="text-sm font-normal text-slate-700 sm:col-span-2">UPI / receipt reference (optional)
                <input value={topupRef} onChange={e=>setTopupRef(e.target.value)} placeholder="UTR ya receipt number" className="mt-1 w-full rounded-xl border p-3 font-normal"/>
              </label>
              <button disabled={topupBusy} className="rounded-xl bg-flame p-3 font-normal text-navy disabled:opacity-50 sm:col-span-2">{topupBusy ? "Sending request…" : "Send top-up request"}</button>
            </form>
            {topupMessage && <p className="mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{topupMessage}</p>}
          </div>
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="mb-3 font-normal">My top-up requests</h2>
            {topupRequests.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-3 text-sm">
              <div><p className="font-normal">{money(r.amount)} · {r.method.toUpperCase()}{r.reference ? ` · ${r.reference}` : ""}</p><p className="text-xs text-slate-400">{date(r.createdAt)}</p></div>
              <span className={`rounded-full px-3 py-1 text-xs font-normal ${r.status === "pending" ? "bg-amber-50 text-amber-700" : r.status === "approved" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{r.status}</span>
            </div>)}
            {topupRequests.length === 0 && <p className="text-sm text-slate-400">No top-up request yet.</p>}
          </div>
          <div className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="mb-3 font-normal">Payment & wallet history</h2>{(walletData?.txns||[]).map(t=><div key={t.id} className="flex justify-between gap-3 border-t py-3 text-sm"><div><p className="font-normal">{t.note || t.kind}</p><p className="text-xs text-slate-400">{date(t.createdAt)} · Balance {money(t.balanceAfter)}</p></div><b className={t.amount<0?"text-red-600":"text-green-700"}>{t.amount<0?"−":"+"}{money(Math.abs(t.amount))}</b></div>)}{!walletData?.txns?.length&&<p className="text-sm text-slate-400">No wallet transactions.</p>}</div>
        </div>}
        {tab==="reviews" && <div className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="mb-4 text-lg font-normal">Customer reviews</h2>{reviews.map((r,i)=><article key={i} className="border-t py-4"><div className="flex items-center justify-between"><b>{r.author}</b><span className="flex items-center gap-1 text-amber-600"><Star size={15} fill="currentColor"/>{r.rating}/5</span></div><p className="mt-2 text-sm text-slate-600">{r.text || "No written comment."}</p></article>)}{reviews.length===0&&<p className="text-sm text-slate-400">No reviews received yet.</p>}</div>}
        {tab==="idcard" && <div className="space-y-4">
          <style>{`@media print { body * { visibility: hidden; } #provider-id-card-print, #provider-id-card-print * { visibility: visible; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } #provider-id-card-print { position: absolute; left: 0; top: 0; box-shadow: none; } }`}</style>
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-normal text-slate-900"><IdCard size={20} className="text-orange-600"/> ID Card &amp; Unique QR</h2>
            <p className="mt-1 text-sm text-slate-500">Koi bhi is QR ko scan karke aapki basic details, verification aur police verification status dekh sakta hai. Admin zarurat padne par aapka QR regenerate kar sakta hai.</p>
            {!provider.qrCode ? <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Aapka unique QR abhi generate nahi hua. Kaamdaar Admin apna QR generate karke ID card de sakta hai.</p> : <>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={`/api/providers/qr/${encodeURIComponent(provider.qrCode)}`} download={`Kaamdaar-Provider-QR-${provider.id}.png`} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-normal text-slate-700"><Download size={16}/> Download QR</a>
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-normal text-white"><Printer size={16}/> Print / Save ID Card</button>
            </div>
            <div id="provider-id-card-print" className="mx-auto mt-6 max-w-sm overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg">
              <div className="px-5 pb-5 pt-4 text-white" style={{ background: "linear-gradient(90deg, #0F2244 0%, #152E57 55%, #2E5C9A 100%)", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
                <div className="flex items-center justify-between"><div><p className="text-[10px] uppercase tracking-[0.28em] text-amber-400">Kaamdaar</p><p className="text-sm font-normal">PROFESSIONAL ID CARD</p></div><span className="rounded-full border border-amber-400/60 bg-amber-400/15 px-2.5 py-1 text-[9px] uppercase text-amber-300">Verified Pro</span></div>
                <div className="mt-4 flex items-center gap-4">{provider.profilePhoto ? <img src={provider.profilePhoto} alt={provider.name} className="h-20 w-20 rounded-2xl border-2 border-amber-400 object-cover" /> : <div className="grid h-20 w-20 place-items-center rounded-2xl border-2 border-amber-400 bg-white/10 text-2xl text-amber-300">{provider.name.slice(0,1).toUpperCase()}</div>}<div className="min-w-0 flex-1"><p className="break-words text-xl font-medium leading-snug text-white" style={{ color: "#ffffff" }}>{provider.name}</p><p className="mt-0.5 font-mono text-[10px] tracking-wider text-amber-200">KMD-PRO-{provider.id.replace(/[^A-Za-z0-9]/g,"").slice(-6).toUpperCase()}</p><div className="mt-2 flex flex-wrap gap-1.5"><span className={`rounded-full px-2 py-0.5 text-[9px] ${provider.verified ? "bg-emerald-400/20 text-emerald-200" : "bg-white/10 text-white/70"}`}>{provider.verified ? "ID Verified" : "ID Pending"}</span><span className={`rounded-full px-2 py-0.5 text-[9px] ${provider.policeVerified ? "bg-sky-400/20 text-sky-200" : "bg-white/10 text-white/70"}`}>{provider.policeVerified ? "Police Verified" : "Police Pending"}</span></div></div></div>
              </div>
              <div className="grid grid-cols-[1fr_auto] gap-3 px-5 py-4 text-[11px]">
                <div className="space-y-2"><div><p className="text-[9px] uppercase tracking-wider text-slate-400">Services</p><p className="font-normal text-slate-800">{(provider.services || []).join(", ") || "—"}</p></div><div><p className="text-[9px] uppercase tracking-wider text-slate-400">Service Areas</p><p className="font-normal text-slate-800">{provider.city || "—"}</p></div><div className="space-y-1 border-t border-slate-200 pt-2 text-slate-700"><p>Mobile: <span className="font-normal text-slate-900">{provider.phone || "—"}</span></p><p>Email: <span className="font-normal text-slate-900">{provider.email || "—"}</span></p><p>Emergency: <span className="font-normal text-slate-900">{provider.emergencyContact || "—"}</span></p></div></div>
                <div className="flex w-24 flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-2"><img src={`/api/providers/qr/${encodeURIComponent(provider.qrCode)}`} alt="Provider QR" className="h-20 w-20 bg-white object-contain" /><p className="mt-1 text-center text-[8px] uppercase tracking-wider text-slate-500">Scan to verify</p></div>
              </div>
              <div className="flex items-center justify-between bg-[#0F2244] px-5 py-2.5 text-[9px] text-slate-300"><span>Official Kaamdaar Professional</span><span className="font-mono text-amber-300">{provider.qrCode}</span></div>
            </div>
            </>}
          </div>
        </div>}
        {docPreview && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setDocPreview(null)}><div className="relative max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}><button type="button" onClick={() => setDocPreview(null)} className="absolute right-3 top-3 z-10 rounded-full bg-white/90 p-2 text-slate-700 shadow hover:bg-white"><XCircle size={20}/></button><div className="bg-slate-100 p-2">{docPreview.url.match(/\.(png|jpe?g|webp|gif)$/i) ? <img src={docPreview.url} alt={docPreview.label} className="mx-auto max-h-[75vh] w-auto object-contain" /> : <iframe src={docPreview.url} title={docPreview.label} className="h-[75vh] w-full" />}</div><div className="border-t px-4 py-3 text-sm font-normal text-slate-700">{docPreview.label}</div></div></div>}
        <p className="flex items-center gap-2 text-xs text-slate-400"><Smartphone size={14}/> On-site jobs ke travel/arrival steps Provider App mein hote hain. Online classes ka poora flow web dashboard se ho sakta hai. Dashboard refreshes automatically.</p>
      </section>
    </div>
  </main>;
}
