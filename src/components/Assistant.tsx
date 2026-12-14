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
import { SERVICE_HI, en as EN, hi as HI } from "../lib/strings";

import { nearbyAreaNames } from "../lib/areas";

interface Msg extends AssistantReply {
  role: "user" | "bot";
  booking?: boolean;
}

interface SpeechResultLike {
  isFinal?: boolean;
  [index: number]: { transcript: string } | undefined;
  length?: number;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult:
    | ((e: { results: ArrayLike<SpeechResultLike> }) => void)
    | null;
  onerror: ((e?: { error?: string }) => void) | null;
  onend: (() => void) | null;
}
type SRCtor = new () => SpeechRecognitionLike;

function getSR(): SRCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** One minute at most; answer 2s after the last words; 0.9s to flush on Stop. */
const LISTEN_MS = 60_000;
const SILENCE_MS = 2_000;
const STOP_FLUSH_MS = 900;
const MAX_RESTARTS = 15;

/**
 * Clean written chat text so the voice sounds spoken, not read from a page.
 * Drops emoji and markup, spells out rupees, units and "yes/no".
 */
/** Chat buttons and links are not spoken; only the answer is. */
const SPOKEN_SKIP = [
  "Search services", "View rates", "Help & Support", "Login", "Book now",
  "See Pros & book", "Show nearby Pros", "How to book?", "View All →", "Explore all services",
  "प्रो देखें और बुक करें", "पास के प्रो दिखाएं", "बुकिंग कैसे करें?",
  "सेवा खोजें", "रेट देखें", "मदद और सहायता", "लॉगिन",
];

function spokenText(text: string, lang: "en" | "hi"): string {
  // Drop UI buttons and links before anything else.
  const lines = text.split(/\n+/).filter((line) => !SPOKEN_SKIP.includes(line.trim()));
  text = lines.join(". ");
  const spoken = text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_`~#>|]/g, " ")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, " ")
    .replace(/₹\s?([\d,]+)/g, lang === "hi" ? "$1 रुपये" : "$1 rupees")
    .replace(/\bkm\/h\b/gi, lang === "hi" ? "किलोमीटर प्रति घंटा" : "kilometres per hour")
    .replace(/\bkm\b/gi, lang === "hi" ? "किलोमीटर" : "kilometres")
    .replace(/\bhrs?\b/gi, lang === "hi" ? "घंटे" : "hours")
    .replace(/\bmins?\b/gi, lang === "hi" ? "मिनट" : "minutes")
    .replace(/(\d)\s?%/g, "$1 percent")
    .replace(/\s*&\s*/g, " and ")
    .replace(/\s*[·•]\s*/g, ", ")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s*\/\s*/g, " or ")
    .replace(/(?<!\d):(?!\d)\s*/g, ", ")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();

  // A person summarizes long answers instead of reading a whole list.
  if (/\d\.\s/.test(spoken)) {
    const intro = spoken.split(/\.\s/)[0].replace(/,\s*$/, "").trim();
    const tail = lang === "hi" ? " Baaki steps screen pe hain." : " The steps are on your screen.";
    return (intro + "." + tail).replace(/\s+/g, " ").trim();
  }
  const sentences = spoken.match(/[^.!?]+[.!?]*/g) ?? [spoken];
  if (sentences.length > 2 || spoken.length > 150) {
    const short = sentences.slice(0, 2).join(" ").trim().replace(/,\s*$/, "");
    const tail = lang === "hi" ? " Baaki details screen pe hain." : " The rest is on your screen.";
    return (short + tail).replace(/\s+/g, " ").trim();
  }
  return spoken;
}

/** Best installed voice for the reply language, Indian English first. */
function pickVoice(voices: SpeechSynthesisVoice[], lang: "en" | "hi"): SpeechSynthesisVoice | null {
  const prefix = lang === "hi" ? "hi" : "en";
  const normalized = (voice: SpeechSynthesisVoice) => voice.lang.toLowerCase().replace("_", "-");
  const indian = voices.filter((voice) => normalized(voice).startsWith(`${prefix}-in`));
  const quality = (voice: SpeechSynthesisVoice) =>
    (/neural|natural/i.test(voice.name) ? 4 : 0) +
    (/google/i.test(voice.name) ? 3 : 0) +
    (/microsoft/i.test(voice.name) ? 2 : 0) +
    (/female|heera|kalpana|swara|priya|neerja|ravi|arjun|amit/i.test(voice.name) ? 1 : 0);
  const best = [...indian].sort((a, b) => quality(b) - quality(a))[0];
  if (best) return best;
  const sameLang = voices.filter((voice) => normalized(voice).startsWith(prefix));
  return sameLang.find((voice) => /google/i.test(voice.name)) ?? sameLang[0] ?? null;
}

function speakOut(text: string, lang: "en" | "hi") {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const spoken = spokenText(text, lang);
  if (!spoken) return;

  const speakNow = () => {
    const synth = window.speechSynthesis;
    const voice = pickVoice(synth.getVoices(), lang);
    const u = new SpeechSynthesisUtterance(spoken);
    u.lang = voice?.lang ?? (lang === "hi" ? "hi-IN" : "en-IN");
    if (voice) u.voice = voice;
    // Indian English pace, with a small pause between sentences.
    u.rate = lang === "hi" ? 0.95 : 0.98;
    u.pitch = 1;
    u.volume = 1;
    synth.cancel();
    synth.speak(u);
  };

  const synth = window.speechSynthesis;
  synth.cancel();
  // Chrome returns an empty voice list until it has loaded them.
  if (synth.getVoices().length > 0) {
    speakNow();
    return;
  }
  let spokenOnce = false;
  const once = () => {
    if (spokenOnce) return;
    spokenOnce = true;
    speakNow();
  };
  synth.addEventListener("voiceschanged", once, { once: true });
  window.setTimeout(once, 700);
}

/** Greeting that fits the user's local time. */
function timeGreeting(now = new Date()): { en: string; hi: string } {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return { en: "Good morning", hi: "सुप्रभात" };
  if (hour >= 12 && hour < 17) return { en: "Good afternoon", hi: "नमस्कार" };
  if (hour >= 17 && hour < 21) return { en: "Good evening", hi: "शुभ संध्या" };
  return { en: "Good night", hi: "शुभ रात्रि" };
}

const ROMAN_HINDI =
  /\b(kya|kyun|kaise|kab|kahan|kidhar|mujhe|mere|meri|mera|aap|tum|hai|hain|ho|karna|kar do|batao|chahiye|abhi|aaj|kal|kitna|kitne|kitni|dikhao|samjhao)\b/i;

/** Words that count as a greeting, including common speech mishearings. */
const GREETING_WORDS = new Set([
  "hi", "hello", "hey", "hallo", "halo", "helo", "hii", "hiii", "hiiii", "hiiiii",
  "namaste", "namaskar", "namaskaram", "hollow", "hallow", "hullo", "hiya", "howdy",
  "greetings", "hela", "hillo", "helo", "hii", "yo", "sup",
]);

/** True when the message is a greeting, even if speech misheard it a little. */
function isGreetingText(text: string): boolean {
  const t = text.toLowerCase().replace(/[^a-z\u0900-\u097F\s]/g, " ").trim();
  if (!t) return false;
  const words = t.split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  // A single greeting word.
  if (words.length === 1 && GREETING_WORDS.has(words[0])) return true;
  // "good morning / afternoon / evening / night / day".
  if (/^good\s+(morning|afternoon|evening|night|day)$/.test(t)) return true;
  // A short utterance that contains a greeting word.
  if (words.length <= 3 && words.some((w) => GREETING_WORDS.has(w))) return true;
  // Mishearing fallback: sounds like hello/hi/hey/namaste.
  if (words.length <= 2 && /\b(h[aeiou]l\w*|hi\b|hey\b|namaste\w*)/i.test(t)) return true;
  // Hindi greetings.
  if (/^(नमस्ते|नमस्कार|हाय|हैलो|हेलो)/.test(t)) return true;
  return false;
}

const LANG_ASK = "Please choose your language · कृपया अपनी भाषा चुनें";
const LANG_BUTTONS = ["English", "हिंदी"];
const CHAT_LANG_KEY = "kaamdaar.assistant.lang";

const ACTION_LABEL: Record<AssistantAction["type"], { en: string; hi: string }> = {
  search: { en: "View results", hi: "परिणाम देखें" },
  service: { en: "See Pros & book", hi: "प्रो देखें और बुक करें" },
  track: { en: "Open dashboard", hi: "डैशबोर्ड खोलें" },
  page: { en: "Open", hi: "खोलें" },
  login: { en: "Login", hi: "लॉगिन" },
};

export default function Assistant() {
  const router = useRouter();
  const { user, ready, location, services, providers } = useApp();
  const { lang, s } = useLang();

     const [open, setOpen] = useState(false);
   const [panelPos, setPanelPos] = useState<{ left: number; top: number } | null>(null);
   const closeTimeRef = useRef(0);
  const [chatLang, setChatLang] = useState<"hi" | "en" | null>(null);
  const [awaitingLang, setAwaitingLang] = useState(false);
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
  const dragDistance = useRef(0);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const viaVoiceRef = useRef(false);
  const guidedRef = useRef(false);
  // Counts rude messages in a row so the calm boundary reply escalates once.
  const abuseCountRef = useRef(0);
  // Voice session: listen up to one minute, finish shortly after the user stops.
  const [voiceText, setVoiceText] = useState("");
  const [listenLeft, setListenLeft] = useState(60);
  const listenTimerRef = useRef<number | null>(null);
  const resultTimerRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const listenDeadlineRef = useRef(0);
  const listeningRef = useRef(false);
  const stoppingRef = useRef(false);
  const restartsRef = useRef(0);
  const voiceFinalRef = useRef("");
  const voicePartialRef = useRef("");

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

  // Remember the chat language across page loads.
  function pickChatLang(next: "hi" | "en") {
    setChatLang(next);
    try {
      window.localStorage.setItem(CHAT_LANG_KEY, next);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CHAT_LANG_KEY);
      if (saved === "hi" || saved === "en") {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the saved chat language once
        setChatLang(saved);
      }
    } catch {
      /* ignore */
    }
  }, []);

  /** Namaste + time greeting, then the language choice. Used at every fresh start. */
  function askLanguage() {
    const greet = timeGreeting();
    push({ role: "bot", text: `Namaste! 👋 ${greet.en}` });
    push({ role: "bot", text: LANG_ASK, suggestions: LANG_BUTTONS });
    setAwaitingLang(true);
  }

  const answer = useCallback(
    async (text: string, viaVoice: boolean) => {
      viaVoiceRef.current = viaVoice;
      push({ role: "user", text });

      // A greeting wakes the bot up and shows the greeting first.
      const isGreeting = isGreetingText(text);
      const textLang: "hi" | "en" = /^[\u0900-\u097F]/.test(text) || ROMAN_HINDI.test(text) ? "hi" : lang === "hi" ? "hi" : "en";
      if (isGreeting) {
        if (chatLang === null && !awaitingLang) { askLanguage(); return; }
        if (chatLang === null) { pickChatLang(textLang); setAwaitingLang(false); }
        const langNow = (chatLang ?? textLang) as "en" | "hi";
        const greetReply = langNow === "hi"
          ? "Namaste! 👋 Kaamdaar Bot mein aapka swagat hai. Batayein, main aapki kya madad kar sakta hoon?"
          : "Hello! 👋 Welcome to Kaamdaar. I’m Kaamdaar Bot. How can I help you today?";
        push({ role: "bot", text: greetReply, suggestions: ["Book kitchen cleaning", "What are the rates?", "How do I book?"] });
        if (viaVoice) speakOut(greetReply, langNow);
        return;
      }

      // Language choice first, then follow the language the user writes in.
      let activeLang = chatLang;
      if (awaitingLang) {
        const choice = text.trim().toLowerCase();
        const greet = timeGreeting();
        const name = user ? ` ${user.firstName || user.phone.slice(-4)}` : "";
        if (/hindi|हिंदी|हिन्दी/.test(choice)) {
          pickChatLang("hi"); setAwaitingLang(false);
          const reply = `${greet.hi}${name}! मैं Kaamdaar Bot हूँ। बताइए, किस काम में मदद चाहिए?`;
          push({ role: "bot", text: reply }); if (viaVoice) speakOut(reply, "hi"); return;
        }
        if (/english|अंग्रेज़ी|angrezi/.test(choice)) {
          pickChatLang("en"); setAwaitingLang(false);
          const reply = `${greet.en}${name}! I am Kaamdaar Bot. What can I help you with?`;
          push({ role: "bot", text: reply }); if (viaVoice) speakOut(reply, "en"); return;
        }
        // No language named: answer in the language of this message, never loop.
        activeLang = textLang;
        pickChatLang(activeLang);
        setAwaitingLang(false);
      }

      const responseLang = (activeLang ?? textLang) as "en" | "hi";
      const messageCtx = { ...ctx, lang: responseLang };

      const known = {
        areas: location ? nearbyAreaNames(location, 10, providers) : undefined,
      };

      const hi = (activeLang ?? responseLang) === "hi";
      const bookingInfo = /(how|kaise|what|kya|matlab|meaning|status|cancel|notification|confirmed|pending|track|refund|payment|why|kyun|kab|kahan|process|help|problem|issue)/i.test(text);
      const wantsBookingStart = /book(ing)?/i.test(text) && !bookingInfo && bookingStep === null;
      if (bookingStep === null && wantsBookingStart) {
        setBookingStep("service");
        const available = services.filter((s) => s.availableInArea !== false);
        const serviceList = available.slice(0, 10).map((s, i) => `${i + 1}. ${s.name} (₹${s.price})`).join("\n");
        const startText = hi
          ? `Booking shuru. Kaunsi service chahiye?\n${serviceList}\nNaam ya number bataiye.`
          : `Booking starting. Which service do you need?\n${serviceList}\nKindly reply with the name or number.`;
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
          const selected = byNumber || matchService(text, services.length ? services : undefined);
          if (!selected) {
            const retry = hi ? "Service nahi mili. List me se naam ya number chuniye." : "Service not found. Kindly choose a name or number from the list.";
            push({ role: "bot", text: retry });
            if (viaVoice) speakOut(retry, responseLang as "en" | "hi");
            return;
          }
          setBookingServiceId(selected.id);
          setBookingStep("mode");
          const modeText = hi ? `${selected.name} selected. Ab bataiye: abhi book karna hai (now) ya schedule (later)?` : `${selected.name} is selected. Kindly reply 'now' for instant or 'schedule' for later.`;
          push({ role: "bot", text: modeText });
          if (viaVoice) speakOut(modeText, responseLang as "en" | "hi");
          return;
        }

        if (bookingStep === "mode") {
          if (!user) {
            resetBooking();
            push({ role: "bot", text: hi ? "Booking ke liye pehle login kijiye." : "Kindly log in before booking.", action: { type: "login" } });
            return;
          }
          const instant = /instant|abhi|now|turant|asap/i.test(text);
          const scheduled = /sched|later|baad|date|time|kal/i.test(text);
          if (!instant && !scheduled) {
            const modeAsk = hi ? "Reply 'now' (abhi) ya 'schedule' (baad me)." : "Kindly reply 'now' or 'schedule'.";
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
              const noAddr = hi ? "Koi saved address nahi mila. Profile me address add kijiye." : "No saved address is there. Kindly add one in your profile.";
              push({ role: "bot", text: noAddr });
              return;
            }
            setBookingStep("address");
            const addrList = list.map((a: any, i: number) => `${i + 1}. ${a.label} - ${a.line1}, ${a.city}`).join("\n");
            const addrText = hi ? `Address choose kijiye:\n${addrList}` : `Kindly choose an address:\n${addrList}`;
            push({ role: "bot", text: addrText });
            if (viaVoice) speakOut(addrText, responseLang as "en" | "hi");
          } catch {
            const errText = hi ? "Address load nahi ho sake." : "Addresses could not be loaded.";
            push({ role: "bot", text: errText });
          } finally {
            setBookingBusy(false);
          }
          return;
        }

        if (bookingStep === "address") {
          if (!bookingAddresses.length) {
            const reload = hi ? "Address list reload ho rahi hai." : "Addresses are loading again.";
            push({ role: "bot", text: reload });
            return;
          }
          const num = Number(text.trim());
          const selected = !Number.isNaN(num) && num >= 1 && num <= bookingAddresses.length
            ? bookingAddresses[num - 1]
            : bookingAddresses.find((a: any) => String(a.label).toLowerCase() === text.trim().toLowerCase());
          if (!selected) {
            const retry = hi ? "Valid address number chuniye." : "Kindly choose a valid address number.";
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
            const dateAsk = hi ? "Date bataiye (YYYY-MM-DD), ya 'today'/'tomorrow'." : "Please enter the date (YYYY-MM-DD), or 'today'/'tomorrow'.";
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
            const retry = hi ? "Date format galat hai. YYYY-MM-DD use kijiye." : "Date is not correct. Kindly use YYYY-MM-DD.";
            push({ role: "bot", text: retry });
            return;
          }
          setBookingDate(date);
          setBookingBusy(true);
          try {
            const point = bookingAddress?.lat != null && bookingAddress?.lng != null ? bookingAddress : location;
            if (!point) {
              const noLoc = hi ? "Location required hai." : "Service location is required.";
              push({ role: "bot", text: noLoc });
              return;
            }
            const params = new URLSearchParams({ serviceId: bookingServiceId, date, lat: String(point.lat), lng: String(point.lng) });
            const res = await fetch(`/api/booking-slots?${params.toString()}`, { cache: "no-store" });
            const data = await res.json();
            const list = (data.slots ?? []) as any[];
            setBookingSlots(list);
            if (!list.length) {
              const none = hi ? "Is date pe slots nahi hain. Dusri date chuniye." : "No slots are there on this date. Kindly choose another date.";
              push({ role: "bot", text: none });
              return;
            }
            setBookingStep("slot");
            const slotList = list.map((s: any, i: number) => `${i + 1}. ${s.start} – ${s.end} (${s.availableProviderCount})`).join("\n");
            const slotText = hi ? `Slot choose kijiye:\n${slotList}` : `Kindly choose a slot:\n${slotList}`;
            push({ role: "bot", text: slotText });
            if (viaVoice) speakOut(slotText, responseLang as "en" | "hi");
          } catch {
            const errText = hi ? "Slots load nahi ho sake." : "Slots could not be loaded.";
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
            const retry = hi ? "Valid slot number chuniye." : "Kindly choose a valid slot number.";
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
                : `Booking is confirmed! ID: ${bookingId}. Kindly wait for provider assignment.`;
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
          const confirmAsk = hi ? "Confirm karne ke liye 'yes' ya cancel ke liye 'no' bataiye." : "Kindly reply 'yes' to confirm or 'no' to cancel.";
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
        const reply = hi ? "Mujhe Unique IT Solutions ki team ne banaya hai." : "The Unique IT Solutions team has made me.";
        push({ role: "bot", text: reply });
        if (viaVoice) speakOut(reply, responseLang as "en" | "hi");
        return;
      }

      const local = localAnswer(text, messageCtx, known, abuseCountRef.current);
      if (local) {
        abuseCountRef.current = local.intent ? abuseCountRef.current + 1 : 0;
        push({ role: "bot", ...local });
        if (viaVoice) speakOut(local.text, responseLang);
        return;
      }

      // Short or greeting-like input the offline engine could not answer:
      // greet the user instead of escalating to the AI (which may refuse).
      if (isGreetingText(text) || text.trim().split(/\s+/).filter(Boolean).length <= 2) {
        const langNow = responseLang as "en" | "hi";
        const greetReply =
          langNow === "hi"
            ? "Namaste! 👋 Kaamdaar Bot mein aapka swagat hai. Batayein, main aapki kya madad kar sakta hoon?"
            : "Hello! 👋 Welcome to Kaamdaar. I’m Kaamdaar Bot. How can I help you today?";
        push({ role: "bot", text: greetReply, suggestions: ["Book kitchen cleaning", "What are the rates?", "How do I book?"] });
        if (viaVoice) speakOut(greetReply, langNow);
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
    [lang, location, msgs, push, services, providers, chatLang, awaitingLang, bookingStep, bookingServiceId, bookingMode, bookingDate, bookingSlot, bookingAddress, bookingAddresses, bookingSlots],
  );

  /** Quick chips: built-in replies for the most common asks. */
  function quick(kind: string) {
    // Reply in the language chosen in the chat, not the page language.
    const replyLang = chatLang ?? lang;
    if (kind === "search") {
      push({
        role: "bot",
        text:
          replyLang === "hi"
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
          text: replyLang === "hi" ? "रेट पेज खोल रहा हूँ।" : "Opening the rates page.",
          action: { type: "page", href: "/services" },
        });
        return;
      }
      const named = top.map((x) => {
        const name = replyLang === "hi" && SERVICE_HI[x.id] ? SERVICE_HI[x.id].name : x.name;
        return `${name} ₹${x.price}`;
      });
      push({
        role: "bot",
        text:
          (replyLang === "hi" ? "शुरुआती रेट: " : "Starting rates: ") + named.join(" · "),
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
    const local = localAnswer(queries[kind] ?? kind, { ...ctx, lang: replyLang });
    const reply = local ?? fallbackReply(replyLang);
    push({ role: "bot", ...reply });
  }

  function clearListenTimers() {
    if (listenTimerRef.current !== null) window.clearInterval(listenTimerRef.current);
    if (resultTimerRef.current !== null) window.clearTimeout(resultTimerRef.current);
    if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
    listenTimerRef.current = null;
    resultTimerRef.current = null;
    stopTimerRef.current = null;
  }

  /** Drop the engine and its callbacks, so a late event cannot act on a new session. */
  function detachRec() {
    const rec = recRef.current;
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.stop();
    } catch {
      /* already stopped */
    }
    recRef.current = null;
  }

  /**
   * End the voice session.
   * "none" sends nothing, "final" sends finished words only,
   * "any" sends the live words when nothing finished.
   */
  function endSession(mode: "none" | "final" | "any") {
    if (!listeningRef.current) return;
    listeningRef.current = false;
    stoppingRef.current = false;
    clearListenTimers();
    const finalText = voiceFinalRef.current.trim();
    const partialText = voicePartialRef.current.trim();
    voiceFinalRef.current = "";
    voicePartialRef.current = "";
    setVoiceText("");
    setListening(false);
    detachRec();
    const heard = finalText || (mode === "any" ? partialText : "");
    if (mode !== "none" && heard) {
      // eslint-disable-next-line no-console -- helps debug speech recognition on a real device
      console.log("[voice] heard:", JSON.stringify(heard));
      void answer(heard, true);
    }
  }

  function startListening() {
    const SR = getSR();
    if (!SR) {
      push({ role: "bot", text: s.assistant.notSupported });
      return;
    }
    if (listeningRef.current) endSession("none");
    else detachRec();

    const rec = new SR();
    const voiceLang = chatLang ?? lang;
    rec.lang = voiceLang === "hi" ? "hi-IN" : "en-IN";
    rec.interimResults = true;
    rec.continuous = true;

    listeningRef.current = true;
    stoppingRef.current = false;
    restartsRef.current = 0;
    voiceFinalRef.current = "";
    voicePartialRef.current = "";
    setVoiceText("");
    setListenLeft(LISTEN_MS / 1000);
    listenDeadlineRef.current = Date.now() + LISTEN_MS;
    recRef.current = rec;
    setListening(true);

    rec.onresult = (e) => {
      if (!listeningRef.current) return;
      let finalText = voiceFinalRef.current;
      let interim = "";
      for (let i = 0; i < e.results.length; i += 1) {
        const result = e.results[i];
        const text = result?.[0]?.transcript?.trim() ?? "";
        if (!text) continue;
        if (result.isFinal) finalText = `${finalText} ${text}`.trim();
        else interim = `${interim} ${text}`.trim();
      }
      voiceFinalRef.current = finalText;
      voicePartialRef.current = interim;
      setVoiceText(interim || finalText);
      if (!finalText) return;

      if (/\b(hallo|hello|halo)\s+kaamdaar\b/i.test(finalText)) {
        const greetLang = chatLang ?? lang;
        const greeting = greetLang === "hi" ? "मैं आपका Kaamdaar साथी हूँ। मैं आपकी क्या मदद कर सकता हूँ?" : "I am your Kaamdaar saathi. Please tell me, how can I help you?";
        endSession("none");
        setOpen(true);
        push({ role: "bot", text: greeting });
        speakOut(greeting, greetLang);
        return;
      }
      // The user tapped Stop and the engine has now finished the last words.
      if (stoppingRef.current) {
        endSession("final");
        return;
      }
      // The user stopped talking: wait a moment for the last words, then answer.
      if (resultTimerRef.current !== null) window.clearTimeout(resultTimerRef.current);
      resultTimerRef.current = window.setTimeout(() => endSession("final"), SILENCE_MS);
    };
    rec.onerror = (e) => {
      const code = e?.error ?? "";
      // Silence and manual stops are normal; a real error stops the session.
      if (code === "no-speech" || code === "aborted") return;
      endSession("none");
      push({ role: "bot", text: lang === "hi" ? "माइक की अनुमति या आवाज़ पहचान में समस्या आई। कृपया माइक्रोफोन अनुमति जाँचें और फिर बोलें।" : "Microphone access or voice recognition failed. Kindly check the permission and try again." });
    };
    rec.onend = () => {
      if (!listeningRef.current) return;
      if (voiceFinalRef.current) {
        endSession("final");
        return;
      }
      // Stop was pressed; some engines never send a final result after stop.
      if (stoppingRef.current) {
        endSession("any");
        return;
      }
      // Silence: hold the session open until the minute is over.
      if (Date.now() < listenDeadlineRef.current && restartsRef.current < MAX_RESTARTS) {
        restartsRef.current += 1;
        try {
          rec.start();
          return;
        } catch {
          /* fall through and end the session */
        }
      }
      endSession("final");
    };

    listenTimerRef.current = window.setInterval(() => {
      const msLeft = listenDeadlineRef.current - Date.now();
      setListenLeft(Math.max(0, Math.ceil(msLeft / 1000)));
      if (msLeft <= 0) endSession("final");
    }, 500);

    try {
      rec.start();
    } catch {
      endSession("none");
    }
  }

  /** User taps Stop: let the engine finish the last words, then send them. */
  function stopListening() {
    if (!listeningRef.current) return;
    const rec = recRef.current;
    if (!rec || voiceFinalRef.current) {
      endSession("final");
      return;
    }
    stoppingRef.current = true;
    try {
      rec.stop();
    } catch {
      endSession("any");
      return;
    }
    if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
    stopTimerRef.current = window.setTimeout(() => endSession("any"), STOP_FLUSH_MS);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- startListening follows lang/chatLang/user via re-registration
  }, [lang, chatLang, user]);

  // Closing the panel ends a running voice session.
  useEffect(() => {
    if (open) return;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot voice cleanup on close
    endSession("none");
  }, [open]);

  // Leaving the page must not leave the microphone on.
  useEffect(
    () => () => {
      listeningRef.current = false;
      clearListenTimers();
      detachRec();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount cleanup only
    [],
  );

  // Every fresh chat starts with Namaste, a time greeting, then the language choice.
  useEffect(() => {
    if (!open || msgs.length > 0 || busy) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot greeting on first open
    if (!awaitingLang) askLanguage();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- greet once per fresh chat
  }, [open, awaitingLang]);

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

    // The after-login greeting follows the same language selection flow.
    if (chatLang === null) {
      const greet = timeGreeting();
      setAwaitingLang(true);
      setMsgs((prev) =>
        prev.length > 0
          ? prev
          : [
              { role: "bot", text: `Namaste! 👋 ${greet.en}` },
              { role: "bot", text: LANG_ASK, suggestions: LANG_BUTTONS },
            ],
      );
      return;
    }

    const dict = chatLang === "hi" ? HI : EN;
    setMsgs((prev) =>
      prev.length > 0
        ? prev
        : [
            {
              role: "bot",
              text: fill(dict.assistant.userGreeting, {
                name: user.firstName || user.phone.slice(-4),
              }),
            },
            {
              role: "bot",
              text: `${dict.assistant.guideTitle}\n${dict.assistant.guide
                .map((g, i) => `${i + 1}. ${g}`)
                .join("\n")}`,
            },
          ],
    );
  }, [ready, user, chatLang]);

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

  // Chip labels follow the chat language, like the replies do.
  const chipDict = (chatLang ?? lang) === "hi" ? HI : EN;
  const quickChips = user ? chipDict.assistant.quick : chipDict.assistant.quickGuest;
  const quickKinds = user ? ["search", "track", "how", "help"] : ["search", "rates", "help", "login"];

  return (
    <>
      {/* floating trigger */}
      <button
        type="button"
        onClick={() => {
          if (didDrag.current && dragDistance.current >= 10) {
            didDrag.current = false;
            dragDistance.current = 0;
            return;
          }
          didDrag.current = false;
          dragDistance.current = 0;
          setOpen((v) => !v);
        }}
        onPointerDown={(e) => { const rect = e.currentTarget.getBoundingClientRect(); dragOffset.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }; dragStart.current = { x: e.clientX, y: e.clientY }; didDrag.current = false; dragDistance.current = 0; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!dragOffset.current || e.buttons === 0) return; if (dragStart.current) { const d = Math.hypot(e.clientX - dragStart.current.x, e.clientY - dragStart.current.y); dragDistance.current = d; if (d > 10) didDrag.current = true; } if (didDrag.current) setLauncher({ left: Math.max(0, Math.min(window.innerWidth - 56, e.clientX - dragOffset.current.x)), top: Math.max(0, Math.min(window.innerHeight - 56, e.clientY - dragOffset.current.y)) }); }}
        onPointerUp={() => { dragOffset.current = null; dragStart.current = null; }}
        onPointerCancel={() => { dragOffset.current = null; dragStart.current = null; }}
        style={launcher ? { left: launcher.left, top: launcher.top, right: "auto", bottom: "auto", touchAction: "none" } : { touchAction: "none" }}
        data-assistant-trigger
        title={s.assistant.openLabel + " · drag to move"}
        aria-label={s.assistant.openLabel}
        className={`fixed bottom-5 right-5 z-[70] grid h-14 w-14 cursor-grab place-items-center rounded-full bg-gradient-to-br from-flame via-amber-300 to-flame-600 text-navy shadow-xl shadow-black/30 ring-4 ring-flame/15 transition duration-300 hover:scale-110 active:cursor-grabbing active:scale-95 bot-glow ${
          open ? "hidden" : "block"
        }`}
      >
        {listening ? <Mic className="h-6 w-6 animate-pulse" /> : <img src="/bot-avatar.jpg" alt="Kaamdaar Bot" className="h-12 w-12 rounded-full object-cover" />}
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
                    {ACTION_LABEL[m.action.type][chatLang ?? lang]}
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
            {listening && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                <Mic className="mt-0.5 h-4 w-4 shrink-0 animate-pulse" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {s.assistant.listening} · {listenLeft}s
                  </p>
                  {voiceText && <p className="mt-0.5 text-xs text-red-600">{voiceText}</p>}
                  <p className="mt-0.5 text-[11px] text-red-500">
                    {(chatLang ?? lang) === "hi" ? "बोलना बंद करेंगे तो सुनना रुक जाएगा।" : "It stops when you stop speaking."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={stopListening}
                  className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-red-600 shadow-sm transition hover:bg-red-100"
                >
                  {(chatLang ?? lang) === "hi" ? "रोकें" : "Stop"}
                </button>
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
              title={listening ? s.assistant.listening : s.assistant.tapToSpeak}
              aria-label={listening ? s.assistant.listening : s.assistant.tapToSpeak}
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
              onFocus={() => {
                if (listening) stopListening();
              }}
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
