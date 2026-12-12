"use client";

/**
 * Global Kaamdaar Assistant — floating chat + voice widget available on
 * every page (guests and logged-in users).
 *
 * - Voice input via Web Speech API, replies spoken back for voice queries.
 * - Offline intent engine answers search / book / track / rates / help in
 *   Hindi & English; anything else escalates to /api/assistant (AI) and
 *   falls back to suggestions when no key is configured.
 * - After login it auto-opens once and walks the user through the flow.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpenText,
  Bot,
  Loader2,
  LogIn,
  MapPin,
  Mic,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useApp } from "./AppProvider";
import { fill, useLang } from "../lib/i18n";
import {
  fallbackReply,
  localAnswer,
  matchService,
  type AssistantAction,
  type AssistantReply,
} from "../lib/assistant";
import { SERVICE_HI } from "../lib/strings";

import { nearbyAreaNames } from "../lib/areas";

interface Msg extends AssistantReply {
  role: "user" | "bot";
  booking?: boolean;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult:
    | ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}
type SRCtor = new () => SpeechRecognitionLike;

function getSR(): SRCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function speakOut(text: string, lang: "en" | "hi") {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text.replace(/\n+/g, ". "));
  const preferredLocale = lang === "hi" ? "hi-IN" : "en-IN";
  const voices = window.speechSynthesis.getVoices();
  const indian = voices.filter((voice) => voice.lang.toLowerCase().replace("_", "-").startsWith(lang === "hi" ? "hi" : "en") && voice.lang.toLowerCase().includes("in"));
  const maleVoice = indian.find((voice) => /male|man|ravi|amit|arjun|rahul|hemant|google.*hindi|hindi.*india/i.test(voice.name));
  const selected = maleVoice ?? indian[0] ?? voices.find((voice) => voice.lang.toLowerCase().startsWith(lang === "hi" ? "hi" : "en"));
  u.lang = selected?.lang ?? preferredLocale;
  if (selected) u.voice = selected;
  u.rate = 0.94;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

const ACTION_LABEL: Record<AssistantAction["type"], { en: string; hi: string }> = {
  search: { en: "View results", hi: "परिणाम देखें" },
  service: { en: "See Pros & book", hi: "प्रो देखें और बुक करें" },
  track: { en: "Open dashboard", hi: "डैशबोर्ड खोलें" },
  page: { en: "Open", hi: "खोलें" },
  login: { en: "Login", hi: "लॉगिन" },
};

function BotFace() {
  const ref = useRef<HTMLDivElement>(null);
  const [pupil, setPupil] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const move = (e: MouseEvent) => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const max = 3;
      setPupil({ x: (dx / dist) * max, y: (dy / dist) * max });
    };
    window.addEventListener("mousemove", move);
    return () => window.removeEventListener("mousemove", move);
  }, []);
  return (
    <div ref={ref} className="relative grid h-8 w-8 place-items-center rounded-full bg-navy shadow-inner">
      <div className="flex gap-1">
        <div className="relative h-3 w-3 rounded-full bg-white">
          <div
            className="absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full bg-navy"
            style={{ transform: `translate(calc(-50% + ${pupil.x}px), calc(-50% + ${pupil.y}px))` }}
          />
        </div>
        <div className="relative h-3 w-3 rounded-full bg-white">
          <div
            className="absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full bg-navy"
            style={{ transform: `translate(calc(-50% + ${pupil.x}px), calc(-50% + ${pupil.y}px))` }}
          />
        </div>
      </div>
      <div className="absolute bottom-1.5 h-0.5 w-3 rounded-full bg-white/80" />
    </div>
  );
}

export default function Assistant() {
  const router = useRouter();
  const { user, ready, location, services, providers } = useApp();
  const { lang, s } = useLang();

     const [open, setOpen] = useState(false);
   const [panelPos, setPanelPos] = useState<{ left: number; top: number } | null>(null);
   const closeTimeRef = useRef(0);
  const [chatLang, setChatLang] = useState<"en" | "hi" | null>(null);
  const [bookingStep, setBookingStep] = useState<"service" | "mode" | "address" | "date" | "slot" | "confirm" | null>(null);
  const [bookingServiceId, setBookingServiceId] = useState("");
  const [bookingMode, setBookingMode] = useState<"instant" | "scheduled">("scheduled");
  const [bookingDate, setBookingDate] = useState("");
  const [bookingSlot, setBookingSlot] = useState("");
  const [bookingAddress, setBookingAddress] = useState<any>(null);
  const [bookingAddresses, setBookingAddresses] = useState<any[]>([]);
  const [bookingSlots, setBookingSlots] = useState<any[]>([]);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [launcher, setLauncher] = useState<{ left: number; top: number } | null>(null);
  const dragOffset = useRef<{ x: number; y: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const didDrag = useRef(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const viaVoiceRef = useRef(false);
  const guidedRef = useRef(false);

  const ctx = {
    lang,
    loggedIn: Boolean(user),
    name: user?.firstName || undefined,
  };

  function resetBooking() {
    setBookingStep(null);
    setBookingServiceId("");
    setBookingMode("scheduled");
    setBookingDate("");
    setBookingSlot("");
    setBookingAddress(null);
    setBookingAddresses([]);
    setBookingSlots([]);
  }

  function buildReview(address: any, service: any, mode: string, date: string, slot: string, hi: boolean) {
    const name = service?.name ?? "";
    const addr = address ? `${address.label}: ${address.line1}, ${address.city}` : "";
    if (hi) {
      return `Booking review:\nService: ${name}\nMode: ${mode === "instant" ? "Abhi" : "Schedule"}\n${mode === "scheduled" ? `Date: ${date}\nTime: ${slot}\n` : ""}Address: ${addr}\nConfirm? yes/no`;
    }
    return `Booking review:\nService: ${name}\nMode: ${mode === "instant" ? "Now" : "Schedule"}\n${mode === "scheduled" ? `Date: ${date}\nTime: ${slot}\n` : ""}Address: ${addr}\nConfirm? yes/no`;
  }

  const push = useCallback((m: Msg) => setMsgs((prev) => [...prev, m]), []);

  const answer = useCallback(
    async (text: string, viaVoice: boolean) => {
      viaVoiceRef.current = viaVoice;
      push({ role: "user", text });

      // First, let the user choose the chat language.
      if (!chatLang) {
        const normalizedText = text.trim().toLowerCase();
        const wantsHi = normalizedText === "hindi" || normalizedText === "हिंदी" || normalizedText === "hi" || /hindi/i.test(text);
        const wantsEn = normalizedText === "english" || normalizedText === "अंग्रेजी" || normalizedText === "en" || /english/i.test(text);
        if (wantsHi || wantsEn) {
          const chosen: "hi" | "en" = wantsHi ? "hi" : "en";
          setChatLang(chosen);
          try { window.localStorage.setItem("kaamdaar.assistant.lang", chosen); } catch { /* ignore */ }
          const confirm = chosen === "hi" ? "Theek hai. Ab main aapko Hindi mein jawab dunga." : "Great. I will reply in English.";
          push({ role: "bot", text: confirm });
          if (viaVoice) speakOut(confirm, chosen);
          return;
        }
        const ask = "Please choose your language first: Hindi or English. Type or say 'Hindi' or 'English'. / Pehle language chuniye: Hindi ya English.";
        push({ role: "bot", text: ask });
        if (viaVoice) speakOut(ask, lang);
        return;
      }

      const romanHindi = /\b(kya|kyun|kaise|kab|kahan|kidhar|mujhe|mere|meri|mera|aap|tum|hai|hain|ho|karna|kar do|batao|chahiye|abhi|aaj|kal|kitna|kitne|kitni|dikhao|samjhao)\b/i.test(text);
      const responseLang = chatLang ?? (/^[\u0900-\u097F]/.test(text) || romanHindi ? "hi" : lang);
      const messageCtx = { ...ctx, lang: responseLang };

      const known = {
        areas: location ? nearbyAreaNames(location, 10, providers) : undefined,
      };

      const hi = (chatLang ?? responseLang) === "hi";
      const wantsBookingStart = /book(ing)?/i.test(text) && !/how to book|how do i book|booking process|kaise book|kaise booking/i.test(text) && bookingStep === null;
      if (bookingStep === null && wantsBookingStart) {
        setBookingStep("service");
        const available = services.filter((s) => s.availableInArea !== false);
        const serviceList = available.slice(0, 10).map((s, i) => `${i + 1}. ${s.name} (₹${s.price})`).join("\n");
        const startText = hi
          ? `Booking shuru. Kaunsi service chahiye?\n${serviceList}\nNaam ya number bataiye.`
          : `Starting booking. Which service do you need?\n${serviceList}\nReply with name or number.`;
        push({ role: "bot", text: startText });
        if (viaVoice) speakOut(startText, responseLang as "en" | "hi");
        return;
      }

      if (bookingStep !== null) {
        if (/cancel|stop|reset|band|ruko/i.test(text)) {
          resetBooking();
          const cancelText = hi ? "Booking cancel kar di." : "Booking cancelled.";
          push({ role: "bot", text: cancelText });
          if (viaVoice) speakOut(cancelText, responseLang as "en" | "hi");
          return;
        }

        if (bookingStep === "service") {
          const available = services.filter((s) => s.availableInArea !== false);
          const num = Number(text.trim());
          const byNumber = !Number.isNaN(num) && num >= 1 && num <= available.length ? available[num - 1] : null;
          const selected = byNumber || matchService(text);
          if (!selected) {
            const retry = hi ? "Service nahi mili. List me se naam ya number chuniye." : "Service not found. Choose a name or number from the list.";
            push({ role: "bot", text: retry });
            if (viaVoice) speakOut(retry, responseLang as "en" | "hi");
            return;
          }
          setBookingServiceId(selected.id);
          setBookingStep("mode");
          const modeText = hi ? `${selected.name} selected. Ab bataiye: abhi book karna hai (now) ya schedule (later)?` : `${selected.name} selected. Reply 'now' for instant or 'schedule' for later.`;
          push({ role: "bot", text: modeText });
          if (viaVoice) speakOut(modeText, responseLang as "en" | "hi");
          return;
        }

        if (bookingStep === "mode") {
          if (!user) {
            resetBooking();
            push({ role: "bot", text: hi ? "Booking ke liye pehle login kijiye." : "Please log in before booking.", action: { type: "login" } });
            return;
          }
          const instant = /instant|abhi|now|turant|asap/i.test(text);
          const scheduled = /sched|later|baad|date|time|kal/i.test(text);
          if (!instant && !scheduled) {
            const modeAsk = hi ? "Reply 'now' (abhi) ya 'schedule' (baad me)." : "Reply 'now' or 'schedule'.";
            push({ role: "bot", text: modeAsk });
            return;
          }
          const nextMode: "instant" | "scheduled" = instant ? "instant" : "scheduled";
          setBookingMode(nextMode);
          setBookingBusy(true);
          try {
            const res = await fetch(`/api/users/${encodeURIComponent(user.id)}/addresses`, { credentials: "same-origin", cache: "no-store" });
            const data = await res.json();
            const list = (data.addresses ?? []) as any[];
            setBookingAddresses(list);
            if (!list.length) {
              resetBooking();
              const noAddr = hi ? "Koi saved address nahi mila. Profile me address add kijiye." : "No saved address found. Add one in your profile.";
              push({ role: "bot", text: noAddr });
              return;
            }
            setBookingStep("address");
            const addrList = list.map((a: any, i: number) => `${i + 1}. ${a.label} - ${a.line1}, ${a.city}`).join("\n");
            const addrText = hi ? `Address choose kijiye:\n${addrList}` : `Choose an address:\n${addrList}`;
            push({ role: "bot", text: addrText });
            if (viaVoice) speakOut(addrText, responseLang as "en" | "hi");
          } catch {
            const errText = hi ? "Address load nahi ho sake." : "Could not load addresses.";
            push({ role: "bot", text: errText });
          } finally {
            setBookingBusy(false);
          }
          return;
        }

        if (bookingStep === "address") {
          if (!bookingAddresses.length) {
            const reload = hi ? "Address list reload ho rahi hai." : "Reloading addresses.";
            push({ role: "bot", text: reload });
            return;
          }
          const num = Number(text.trim());
          const selected = !Number.isNaN(num) && num >= 1 && num <= bookingAddresses.length
            ? bookingAddresses[num - 1]
            : bookingAddresses.find((a: any) => String(a.label).toLowerCase() === text.trim().toLowerCase());
          if (!selected) {
            const retry = hi ? "Valid address number chuniye." : "Choose a valid address number.";
            push({ role: "bot", text: retry });
            return;
          }
          setBookingAddress(selected);
          if (bookingMode === "instant") {
            const today = new Date().toISOString().slice(0, 10);
            setBookingDate(today);
            setBookingSlot("ASAP");
            setBookingStep("confirm");
            const review = buildReview(selected, services.find((s) => s.id === bookingServiceId), bookingMode, today, "ASAP", hi);
            push({ role: "bot", text: review });
            if (viaVoice) speakOut(review, responseLang as "en" | "hi");
          } else {
            setBookingStep("date");
            const dateAsk = hi ? "Date bataiye (YYYY-MM-DD), ya 'today'/'tomorrow'." : "Enter date (YYYY-MM-DD), or 'today'/'tomorrow'.";
            push({ role: "bot", text: dateAsk });
            if (viaVoice) speakOut(dateAsk, responseLang as "en" | "hi");
          }
          return;
        }

        if (bookingStep === "date") {
          let date = text.trim();
          if (/today|aaj/i.test(date)) date = new Date().toISOString().slice(0, 10);
          else if (/tomorrow|kal/i.test(date)) {
            const d = new Date();
            d.setDate(d.getDate() + 1);
            date = d.toISOString().slice(0, 10);
          }
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            const retry = hi ? "Date format galat hai. YYYY-MM-DD use kijiye." : "Invalid date. Use YYYY-MM-DD.";
            push({ role: "bot", text: retry });
            return;
          }
          setBookingDate(date);
          setBookingBusy(true);
          try {
            const point = bookingAddress?.lat != null && bookingAddress?.lng != null ? bookingAddress : location;
            if (!point) {
              const noLoc = hi ? "Location required hai." : "A service location is required.";
              push({ role: "bot", text: noLoc });
              return;
            }
            const params = new URLSearchParams({ serviceId: bookingServiceId, date, lat: String(point.lat), lng: String(point.lng) });
            const res = await fetch(`/api/booking-slots?${params.toString()}`, { cache: "no-store" });
            const data = await res.json();
            const list = (data.slots ?? []) as any[];
            setBookingSlots(list);
            if (!list.length) {
              const none = hi ? "Is date pe slots nahi hain. Dusri date chuniye." : "No slots on this date. Choose another date.";
              push({ role: "bot", text: none });
              return;
            }
            setBookingStep("slot");
            const slotList = list.map((s: any, i: number) => `${i + 1}. ${s.start} – ${s.end} (${s.availableProviderCount})`).join("\n");
            const slotText = hi ? `Slot choose kijiye:\n${slotList}` : `Choose a slot:\n${slotList}`;
            push({ role: "bot", text: slotText });
            if (viaVoice) speakOut(slotText, responseLang as "en" | "hi");
          } catch {
            const errText = hi ? "Slots load nahi ho sake." : "Could not load slots.";
            push({ role: "bot", text: errText });
          } finally {
            setBookingBusy(false);
          }
          return;
        }

        if (bookingStep === "slot") {
          const num = Number(text.trim());
          const selected = !Number.isNaN(num) && num >= 1 && num <= bookingSlots.length
            ? bookingSlots[num - 1]
            : bookingSlots.find((s: any) => s.start === text.trim());
          if (!selected) {
            const retry = hi ? "Valid slot number chuniye." : "Choose a valid slot number.";
            push({ role: "bot", text: retry });
            return;
          }
          setBookingSlot(selected.start);
          setBookingStep("confirm");
          const review = buildReview(bookingAddress, services.find((s) => s.id === bookingServiceId), bookingMode, bookingDate, selected.start, hi);
          push({ role: "bot", text: review });
          if (viaVoice) speakOut(review, responseLang as "en" | "hi");
          return;
        }

        if (bookingStep === "confirm") {
          if (/yes|confirm|haan|ha|ok|theek/i.test(text)) {
            setBookingBusy(true);
            try {
              const payload = {
                serviceId: bookingServiceId,
                address: bookingAddress,
                mode: bookingMode,
                date: bookingMode === "instant" ? new Date().toISOString().slice(0, 10) : bookingDate,
                slot: bookingMode === "instant" ? "ASAP" : bookingSlot,
                originPoint: bookingAddress?.lat != null && bookingAddress?.lng != null ? { lat: bookingAddress.lat, lng: bookingAddress.lng } : undefined,
              };
              const response = await fetch("/api/bookings", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
              });
              const data = await response.json();
              if (!response.ok) throw new Error(data.error || "Booking failed");
              const bookingId = String(data.booking?.id ?? "");
              const successText = hi
                ? `Booking confirm ho gayi! ID: ${bookingId}. Provider assignment ka wait kijiye.`
                : `Booking confirmed! ID: ${bookingId}. Please wait for provider assignment.`;
              push({ role: "bot", text: successText });
              if (viaVoice) speakOut(successText, responseLang as "en" | "hi");
              resetBooking();
            } catch (e) {
              const failText = e instanceof Error ? e.message : (hi ? "Booking fail ho gayi." : "Booking failed.");
              push({ role: "bot", text: failText });
            } finally {
              setBookingBusy(false);
            }
            return;
          }
          if (/no|cancel|nahi/i.test(text)) {
            resetBooking();
            const cancelText = hi ? "Booking cancel kar di." : "Booking cancelled.";
            push({ role: "bot", text: cancelText });
            return;
          }
          const confirmAsk = hi ? "Confirm karne ke liye 'yes' ya cancel ke liye 'no' bataiye." : "Reply 'yes' to confirm or 'no' to cancel.";
          push({ role: "bot", text: confirmAsk });
          return;
        }

        return;
      }

      if (/naam|name/i.test(text) && /kya|what|your|aapka|tumhara|batao/i.test(text)) {
        const reply = hi ? "Mera naam Kaamdaar Bot hai." : "My name is Kaamdaar Bot.";
        push({ role: "bot", text: reply });
        if (viaVoice) speakOut(reply, responseLang as "en" | "hi");
        return;
      }
      if (/kisne banaya|who (made|created|built)|made you|banaya/i.test(text)) {
        const reply = hi ? "Mujhe Unique IT Solutions ki team ne banaya hai." : "I was created by the Unique IT Solutions team.";
        push({ role: "bot", text: reply });
        if (viaVoice) speakOut(reply, responseLang as "en" | "hi");
        return;
      }

      const local = localAnswer(text, messageCtx, known);
      if (local) {
        push({ role: "bot", ...local });
        if (viaVoice) speakOut(local.text, responseLang);
        return;
      }

      setBusy(true);
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            lang: responseLang,
            history: msgs
              .filter((m) => m.role === "user" || m.role === "bot")
              .slice(-6)
              .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text })),
          }),
        });
        const data = (await res.json()) as { reply?: string | null };
        const reply = data.reply
          ? { text: data.reply }
          : fallbackReply(responseLang);
        push({ role: "bot", ...reply });
        if (viaVoice) speakOut(reply.text, responseLang);
      } catch {
        const fb = fallbackReply(responseLang);
        push({ role: "bot", ...fb });
        if (viaVoice) speakOut(fb.text, responseLang);
      } finally {
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ctx/msgs captured intentionally
    [lang, location, msgs, push, services, providers, chatLang, bookingStep, bookingServiceId, bookingMode, bookingDate, bookingSlot, bookingAddress, bookingAddresses, bookingSlots],
  );

  /** Quick chips: built-in replies for the most common asks. */
  function quick(kind: string) {
    if (kind === "search") {
      push({
        role: "bot",
        text:
          lang === "hi"
            ? "सभी सेवाएं श्रेणी और रेट के साथ खोल रहा हूँ।"
            : "Opening all services with categories and rates.",
        action: { type: "page", href: "/services" },
      });
      return;
    }
    if (kind === "rates") {
      const top = services.filter((x) => x.popular).slice(0, 3);
      if (top.length === 0) {
        push({
          role: "bot",
          text: lang === "hi" ? "रेट पेज खोल रहा हूँ।" : "Opening the rates page.",
          action: { type: "page", href: "/services" },
        });
        return;
      }
      const named = top.map((x) => {
        const name = lang === "hi" && SERVICE_HI[x.id] ? SERVICE_HI[x.id].name : x.name;
        return `${name} ₹${x.price}`;
      });
      push({
        role: "bot",
        text:
          (lang === "hi" ? "शुरुआती रेट: " : "Starting rates: ") + named.join(" · "),
        action: { type: "page", href: "/services" },
      });
      return;
    }
    const queries: Record<string, string> = {
      track: "track my booking",
      how: "how to book",
      help: "help",
      login: "login",
    };
    const local = localAnswer(queries[kind] ?? kind, ctx);
    const reply = local ?? fallbackReply(lang);
    push({ role: "bot", ...reply });
  }

  function startListening() {
    const SR = getSR();
    if (!SR) {
      push({ role: "bot", text: s.assistant.notSupported });
      return;
    }
    recRef.current?.stop();
    const rec = new SR();
    rec.lang = lang === "hi" ? "hi-IN" : "en-IN";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript?.trim() ?? "";
      if (!transcript) return;
      if (/\b(hallo|hello|halo)\s+kaamdaar\b/i.test(transcript)) {
        const greeting = lang === "hi" ? "मैं आपका Kaamdaar साथी हूँ। मैं आपकी क्या मदद कर सकता हूँ?" : "I am your Kaamdaar assistant. How can I help you?";
        setOpen(true);
        push({ role: "bot", text: greeting });
        speakOut(greeting, lang);
        return;
      }
      void answer(transcript, true);
    };
    rec.onerror = () => { setListening(false); push({ role: "bot", text: lang === "hi" ? "माइक की अनुमति या आवाज़ पहचान में समस्या आई। कृपया माइक्रोफोन अनुमति जाँचें और फिर बोलें।" : "Microphone access or speech recognition failed. Please check permission and try again." }); };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  function stopListening() {
    recRef.current?.stop();
    setListening(false);
  }

  // open via navbar mic / home CTAs
  useEffect(() => {
    function onOpen(e: Event) {
      const detail = (e as CustomEvent<{ listen?: boolean }>).detail ?? {};
      setOpen(true);
      if (detail.listen) setTimeout(startListening, 350);
    }
    window.addEventListener("kaamdaar:assistant", onOpen);
    return () => window.removeEventListener("kaamdaar:assistant", onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- startListening follows lang/user via re-registration
  }, [lang, user]);

  // restore chosen chat language
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("kaamdaar.assistant.lang");
      if (saved === "hi" || saved === "en") setChatLang(saved);
    } catch {
      /* ignore */
    }
  }, []);

  // first open → ask language, then greet
  useEffect(() => {
    if (!open || msgs.length > 0 || busy) return;
    if (!chatLang) {
      const ask = "Please choose your language first: Hindi or English. Type or say 'Hindi' or 'English'. / Pehle language chuniye: Hindi ya English.";
      push({ role: "bot", text: ask });
      return;
    }
    const text = user
      ? fill(s.assistant.userGreeting, { name: user.firstName || user.phone.slice(-4) })
      : s.assistant.guestGreeting;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot greeting when the panel first opens
    push({ role: "bot", text });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- greet once per open
  }, [open, chatLang]);

  // after login: auto-open once and guide the user
  useEffect(() => {
    if (!ready || !user || guidedRef.current) return;
    guidedRef.current = true;
    const key = `kaamdaar.guide.${user.id}`;
    try {
      if (window.localStorage.getItem(key)) return;
      window.localStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot guide prompt after login
    setOpen(true);
    setMsgs((prev) =>
      prev.length > 0
        ? prev
        : [
            {
              role: "bot",
              text: fill(s.assistant.userGreeting, {
                name: user.firstName || user.phone.slice(-4),
              }),
            },
            {
              role: "bot",
              text: `${s.assistant.guideTitle}\n${s.assistant.guide
                .map((g, i) => `${i + 1}. ${g}`)
                .join("\n")}`,
            },
          ],
    );
  }, [ready, user, s]);

  // Slowly glide a manually dragged bot launcher back to its default bottom-right spot.
  useEffect(() => {
    if (open || !launcher) return;
    const timer = window.setInterval(() => {
      setLauncher((current) => {
        if (!current) return null;
        const target = { left: Math.max(12, window.innerWidth - 76), top: Math.max(12, window.innerHeight - 76) };
        const dx = target.left - current.left;
        const dy = target.top - current.top;
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return null;
        return { left: current.left + dx * 0.035, top: current.top + dy * 0.035 };
      });
    }, 80);
    return () => window.clearInterval(timer);
  }, [launcher, open]);

  // keep messages scrolled to bottom
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy, open]);

  // hide the chat panel when clicking outside it
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const panel = document.querySelector("[data-assistant-panel]");
      const trigger = document.querySelector("[data-assistant-trigger]");
      const target = e.target as Node;
      if (panel && !panel.contains(target) && !(trigger && trigger.contains(target))) {
        const rect = (panel as HTMLElement).getBoundingClientRect();
        setPanelPos({ left: rect.left, top: rect.top });
        closeTimeRef.current = Date.now();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  function runAction(action: AssistantAction) {
    if (action.type === "search") {
      router.push(`/services${action.q ? `?q=${encodeURIComponent(action.q)}` : ""}`);
    } else if (action.type === "service") {
      router.push(`/services/${action.id}/providers`);
    } else if (action.type === "track") {
      router.push(user ? "/dashboard" : "/login?next=/dashboard");
    } else if (action.type === "login") {
      router.push("/login");
    } else {
      router.push(action.href);
    }
    setOpen(false);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    void answer(text, false);
  }

  const quickChips = user ? s.assistant.quick : s.assistant.quickGuest;
  const quickKinds = user ? ["search", "track", "how", "help"] : ["search", "rates", "help", "login"];

  return (
    <>
      {/* floating trigger */}
      <button
        type="button"
        onClick={() => { if (didDrag.current) { didDrag.current = false; return; } setOpen((v) => !v); }}
        onPointerDown={(e) => { const rect = e.currentTarget.getBoundingClientRect(); dragOffset.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }; dragStart.current = { x: e.clientX, y: e.clientY }; didDrag.current = false; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!dragOffset.current || e.buttons === 0) return; if (dragStart.current && Math.hypot(e.clientX - dragStart.current.x, e.clientY - dragStart.current.y) > 6) didDrag.current = true; if (didDrag.current) setLauncher({ left: Math.max(0, Math.min(window.innerWidth - 56, e.clientX - dragOffset.current.x)), top: Math.max(0, Math.min(window.innerHeight - 56, e.clientY - dragOffset.current.y)) }); }}
        onPointerUp={() => { dragOffset.current = null; dragStart.current = null; }}
        onPointerCancel={() => { dragOffset.current = null; dragStart.current = null; }}
        style={launcher ? { left: launcher.left, top: launcher.top, right: "auto", bottom: "auto", touchAction: "none" } : { touchAction: "none" }}
        data-assistant-trigger
        onMouseEnter={() => { if (!open && Date.now() - closeTimeRef.current > 400) setOpen(true); }}
        title={s.assistant.openLabel + " · drag to move"}
        aria-label={s.assistant.openLabel}
        className={`fixed bottom-5 right-5 z-[70] grid h-14 w-14 cursor-grab place-items-center rounded-full bg-gradient-to-br from-flame via-amber-300 to-flame-600 text-navy shadow-xl shadow-black/30 ring-4 ring-flame/15 transition duration-300 hover:scale-110 active:cursor-grabbing active:scale-95 ${
          open ? "hidden" : "block"
        }`}
      >
        {listening ? <Mic className="h-6 w-6 animate-pulse" /> : <BotFace />}
      </button>

      {/* panel */}
      {open && (
        <div
          data-assistant-panel
          style={panelPos ? { left: panelPos.left, top: panelPos.top, right: "auto", bottom: "auto" } : undefined}
          className={`fixed z-[70] flex w-[min(92vw,26rem)] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-black/30 ${panelPos ? "" : "bottom-5 right-5"}`}
        >
          {/* header */}
          <div className="flex items-center gap-3 bg-navy px-4 py-3.5 text-white">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-flame text-navy">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">Kaamdaar Bot</p>
              <p className="truncate text-[11px] text-blue-200">Your booking companion · आपका सेवा साथी</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const panel = document.querySelector("[data-assistant-panel]");
                if (panel) {
                  const rect = (panel as HTMLElement).getBoundingClientRect();
                  setPanelPos({ left: rect.left, top: rect.top });
                }
                closeTimeRef.current = Date.now();
                setOpen(false);
              }}
              className="rounded-full p-1.5 text-blue-200 transition hover:bg-white/10 hover:text-white"
              aria-label={s.assistant.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* messages */}
          <div ref={scrollRef} className="flex max-h-[55vh] min-h-[16rem] flex-1 flex-col gap-3 overflow-y-auto bg-offwhite p-4">
            {msgs.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${
                    m.role === "user"
                      ? "rounded-br-md bg-blue-600 text-white"
                      : "rounded-bl-md border border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {m.text}
                </div>
                {m.action && (
                  <button
                    type="button"
                    onClick={() => runAction(m.action!)}
                    className="mt-1.5 flex items-center gap-1.5 rounded-full bg-flame px-3.5 py-1.5 text-xs font-bold text-navy transition hover:bg-flame-400"
                  >
                    {m.action.type === "service" ? (
                      <BookOpenText className="h-3.5 w-3.5" />
                    ) : m.action.type === "track" ? (
                      <MapPin className="h-3.5 w-3.5" />
                    ) : m.action.type === "login" ? (
                      <LogIn className="h-3.5 w-3.5" />
                    ) : null}
                    {ACTION_LABEL[m.action.type][lang]}
                  </button>
                )}
                {m.suggestions && m.suggestions.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {m.suggestions.map((sg) => (
                      <button
                        key={sg}
                        type="button"
                        onClick={() => void answer(sg, false)}
                        className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
                      >
                        {sg}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> {s.assistant.thinking}
              </div>
            )}
          </div>


          {/* quick chips */}
          <div className="flex flex-wrap gap-1.5 border-t border-slate-100 bg-white px-3 pt-2.5">
            {quickChips.map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => quick(quickKinds[i])}
                className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-flame-400 hover:text-flame-600"
              >
                {label}
              </button>
            ))}
          </div>

          {/* input */}
          <form onSubmit={submit} className="flex items-center gap-2 bg-white p-3">
            <button
              type="button"
              onClick={() => (listening ? stopListening() : startListening())}
              title={s.assistant.tapToSpeak}
              aria-label={s.assistant.tapToSpeak}
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition ${
                listening
                  ? "animate-pulse bg-red-500 text-white"
                  : "bg-flame-100 text-flame-600 hover:bg-flame hover:text-navy"
              }`}
            >
              <Mic className="h-5 w-5" />
            </button>
            <input
              value={listening ? s.assistant.listening : input}
              onChange={(e) => setInput(e.target.value)}
              onFocus={() => setListening(false)}
              placeholder={listening ? s.assistant.listening : s.assistant.placeholder}
              disabled={listening}
              className="min-w-0 flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none transition focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label={s.assistant.send}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-600 text-white transition hover:bg-blue-700 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
