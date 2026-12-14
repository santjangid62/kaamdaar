/**
 * Local assistant engine — handles the high-value intents without any AI
 * backend so voice/chat works out of the box (search, book, track, rates,
 * help, login). Anything it cannot answer is escalated to /api/assistant
 * (AI) by the widget, which falls back to suggestions if no key is set.
 */
import { SERVICES as DEFAULT_SERVICES } from "./seed";
import type { Service } from "./types";

/**
 * Catalogue the assistant reasons over. Defaults to the seed, and is swapped
 * for the live database catalogue by the API route (server) or AppProvider
 * (browser) — so new/edited services from the Admin panel are picked up.
 */
let SERVICES: Service[] = DEFAULT_SERVICES;

export function setCatalog(services: Service[]) {
  if (services.length > 0) SERVICES = services;
}
import { SERVICE_HI, SERVICE_DETAIL_HI, type Lang } from "./strings";
import { knowledgeReply, OUT_OF_SCOPE_EN, OUT_OF_SCOPE_HI, abusiveReply } from "./botKnowledge";

export type AssistantAction =
  | { type: "search"; q: string }
  | { type: "service"; id: string }
  | { type: "track" }
  | { type: "page"; href: string }
  | { type: "login" };

export interface AssistantReply {
  text: string;
  suggestions?: string[];
  action?: AssistantAction;
  /** Set when the reply answers abuse or a threat, so the chat can track repeats. */
  intent?: "abuse" | "threat";
}

export interface AssistantContext {
  lang: Lang;
  loggedIn: boolean;
  name?: string;
}

/** Open the floating assistant (optionally straight into listening mode). */
export function openVoiceAssistant(listen = true) {
  window.dispatchEvent(
    new CustomEvent("kaamdaar:assistant", { detail: { listen } }),
  );
}

function norm(s: string): string {
  // \p{M} keeps Hindi vowel marks, so "नमस्ते" is not split apart.
  return s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

/** Best-matching service for a free-text query, or null. */
export function matchService(query: string, catalog: Service[] = SERVICES): (typeof SERVICES)[number] | null {
  const q = norm(query);
  if (!q) return null;

  // 1. direct id / name / Hindi name match
  let best: (typeof SERVICES)[number] | null = null;
  let bestScore = 0;
  for (const s of catalog) {
    const hi = SERVICE_HI[s.id];
    const names = [s.name, s.category, hi?.name ?? ""].map(norm);
    for (const name of names) {
      if (!name) continue;
      if (q === name) return s;
      if (q.includes(name) && name.length > bestScore) {
        best = s;
        bestScore = name.length;
      } else if (name.includes(q) && q.length >= 4 && q.length > bestScore) {
        best = s;
        bestScore = q.length;
      }
    }
  }
  if (best) return best;

  // 2. loose word overlap (handles "kitchen ki safai", "AC jaise extras")
  const skip = new Set([
    "kya", "kaise", "karun", "karo", "kar", "karein", "hai", "hain", "ho", "rahi", "raha", "mein", "meri", "mere", "mujhe", "kaam",
    "what", "how", "why", "when", "where", "who", "which", "is", "are", "was", "were", "can", "could", "should", "would",
    "do", "does", "did", "my", "me", "we", "our", "the", "and", "for", "with", "you", "your", "please", "tell", "give", "know",
    "this", "that", "these", "those", "from", "about", "any", "some", "there", "here", "today", "not", "no", "yes", "aap", "aapka",
  ]);
  const words = norm(query).split(" ").filter((w) => w.length >= 2 && !skip.has(w));
  const wordSet = new Set(words);
  for (const s of catalog) {
    const hi = SERVICE_HI[s.id];
    const hay = norm(`${s.name} ${s.category} ${hi?.name ?? ""}`);
    const hayWords = hay.split(" ");
    const nameWords = norm(`${s.name} ${hi?.name ?? ""}`).split(" ").filter(Boolean);
    let hits = nameWords.filter((nw) => wordSet.has(nw)).length * 2;
    hits += words.filter((w) =>
      hayWords.some((h) => h === w || (/[\u0900-\u097F]/.test(w) && w.length >= 3 && (h.startsWith(w) || w.startsWith(h)))),
    ).length;
    if (hits > 0 && hits > bestScore) {
      best = s;
      bestScore = hits;
    }
  }
  return best;
}

/** Category match for queries like "cleaning dikhao" / "safai wali services". */
function matchCategory(query: string): string | null {
  const q = norm(query);
  const cats = Array.from(new Set(SERVICES.map((s) => s.category)));
  for (const c of cats) {
    if (q.includes(norm(c))) return c;
  }
  const hints: Array<[string[], string]> = [
    [["safai", "saaf", "cleaning", "clean"], "Cleaning"],
    [["rasoi", "kitchen", "bartan", "kitchen"], "Kitchen"],
    [["kapde", "laundry", "dhulai", "istri", "iron"], "Laundry"],
    [["appliance", "fridge", "fan", "washing"], "Appliances"],
    [["party", "special", "packing", "plant"], "Special"],
    [["hourly", "ghante", "flexible"], "Flexible Help"],
  ];
  for (const [keys, cat] of hints) {
    if (keys.some((k) => q.includes(k))) return cat;
  }
  return null;
}

/** True when the (normalized) query is a greeting, including speech mishearings. */
function isGreetingQuery(q: string): boolean {
  if (!q) return false;
  const t = q.toLowerCase().trim();
  if (/^(hi|hello|hey|hallo|halo|helo|hii+|namaste|namaskar|namaskaram|hollow|hallow|hullo|hiya|howdy|greetings)(\s|$)/.test(t)) return true;
  if (/^good\s+(morning|afternoon|evening|night|day)(\s|$)/.test(t)) return true;
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length <= 2 && /\b(h[aeiou]l\w*|hi\b|hey\b|namaste\w*)/i.test(t)) return true;
  if (/^(नमस्ते|नमस्कार|हाय|हैलो|हेलो)/.test(t)) return true;
  return false;
}

/** Keep the local/offline assistant within the Kaamdaar product domain. */
export function isKaamdaarTopic(query: string): boolean {
  const q = norm(query);
  if (!q) return false;
  // A very short utterance (often a misheard greeting) must not trigger
  // the "I can only help with Kaamdaar" refusal.
  if (q.split(/\s+/).filter(Boolean).length <= 2) return true;
  if (matchService(q) || matchCategory(q)) return true;
  if (isGreetingQuery(q)) return true;
  if (/(your name|what is your name|who are you|who made you|who created you|who built you|who developed you|who is your developer|who trained you|your creator|what can you do|how can you help|tum mere liye kya|aap kya kar sakte|aapka naam|naam kya|aap kaun|kisne banaya|kisne banaya hai|kisne develop|kisne developed|kisne train|aapko kisne|आपका नाम|तुम्हारा नाम|कौन हो|कौन हैं|किसने बनाया|किसने डेवलप|किसने विकसित|आपको किसने डेवलप|आपके डेवलपर|किसने प्रशिक्षित|आपके निर्माता)/i.test(query)) return true;
  return /(kaamdaar|service|services|clean|cleaning|kitchen|bathroom|car wash|vehicle|plumb|electric|air condition|pest|salon|repair|book|booking|reserve|schedule|appointment|reschedule|provider|professional|partner|address|location|jaipur|slot|available|availability|price|rate|cost|payment|pay|refund|invoice|coupon|discount|cancel|track|status|account|profile|login|logout|otp|password|wallet|kyc|commission|payout|complaint|rating|review|onboarding|support|privacy|security|fraud|scam|notification|crash|error|delete|सेवा|बुक|बुकिंग|सफाई|किचन|रसोई|बाथरूम|गाड़ी|कार|प्लंबर|बिजली|इलेक्ट्रिशियन|एसी|मरम्मत|पता|लोकेशन|जयपुर|रेट|कीमत|भुगतान|प्रोवाइडर|ट्रैक|स्टेटस|रद्द|लॉगिन|मदद|सहायता|शिकायत|वॉलेट|कमीशन|इनवॉइस|कूपन|छूट|रेटिंग|समीक्षा|साझेदार|सुरक्षा|गोपनीयता|धोखा|नोटिफिकेशन|क्रैश|एरर|अकाउंट|खाता|पासवर्ड|ओटीपी|KYC|केवाईसी)/i.test(query);
}

const GUIDE = [
  "1. Search the service — type or speak the name",
  "2. Pick a Pro near you, fix the date and time",
  "3. Confirm the booking, pay after the service",
  "4. Track it live from your dashboard",
];

/**
 * Try to answer locally. Returns null when the query needs the AI backend.
 */
export function localAnswer(
  query: string,
  ctx: AssistantContext,
  known?: { areas?: string[] },
  abuseCount = 0,
): AssistantReply | null {
  const q = norm(query);
  if (!q) return null;
  const hi = ctx.lang === "hi";

  // Rude or threatening messages get the approved calm reply, not a service match.
  const abuse = abusiveReply(query, ctx.lang, abuseCount);
  if (abuse) return { text: abuse.text, intent: abuse.kind };

  const service = matchService(q);
  const providerTrouble = /(not getting booking|no booking|booking nahi aa|online hoon|online but|not receiving booking)/i.test(query);
  const wantsBook =
    !providerTrouble && /(book|buk|lagwa|karwa|kervana|booking|बुक|लगव|करवा)/i.test(query);
  const wantsTrack = /(track|kahan|kab pahunch|meri booking|my booking|booking status|status of my booking|ट्रैक|मेरी बुकिंग|कहाँ)/i.test(query);
  const wantsPrice = /(rate|price|kitna|kitne|cost|how much|दाम|कीमत|कितना|कितने|रेट|भाव)/i.test(query);
  const wantsHelp = /(help|madad|support|complain|shikayat|मदद|सहायता|शिकायत|सपोर्ट)/i.test(query);
  const wantsLogin = /(login|log in|signin|sign in|laut|लॉगिन|लॉग इन|साइन)/i.test(query);
  const wantsHow = /(kaise|how|कैसे|तरीका)/i.test(query);
  const wantsBookingHow = /(how to book|how do i book|booking process|book kaise|booking kaise|kaise book|kaise booking|बुकिंग कैसे|कैसे बुक)/i.test(query);
  const wantsExplore = /(show|list|services|options|dikhao|batao|kaun kaun|kya kya|browse|available|दिखाओ|बताओ|कौन कौन|क्या क्या|सेवाएं|सेवाएँ)/i.test(query);
  const wantsAreas = /(area|ilake|nearby area|इलाके|क्षेत्र|एरिया)/i.test(query);
  // \b does not work after Devanagari, so end the greeting on a space or the end.
  const greeting = isGreetingQuery(q);
  const asksIdentity = /(your name|what is your name|who are you|aapka naam|naam kya|aap kaun|आपका नाम|तुम्हारा नाम|कौन हो|कौन हैं)/i.test(query);
  const asksCapabilities = /(what can you do|what can you help|how can you help|what do you do|tum mere liye kya|mere liye kya kar|aap kya kar sakte|आप मेरे लिए क्या|मेरे लिए क्या कर|आप क्या कर सकते|क्या मदद कर सकते)/i.test(query);
  if (asksIdentity) return { text: hi ? "मेरा नाम Kaamdaar Bot है। मैं Kaamdaar का आपका डिजिटल साथी हूँ। आप मुझसे चैट या बोलकर बात कर सकते हैं।" : "My name is Kaamdaar Bot. I am your digital saathi for Kaamdaar. You can chat or speak with me, whichever is comfortable.", suggestions: hi ? ["तुम मेरे लिए क्या कर सकते हो?", "सेवाएँ कौन-कौन सी हैं?"] : ["What can you do for me?", "What services do you offer?"] };
  if (asksCapabilities) return { text: hi ? "मैं Kaamdaar की सेवाएँ और कीमतें बताने, पास के प्रो खोजने, बुकिंग शुरू कराने, बुकिंग ट्रैक करने और लॉगिन, भुगतान, रद्दीकरण व सहायता संबंधी सवालों के जवाब देने में मदद कर सकता हूँ। आप हिंदी या English में टाइप करके या बोलकर बात कर सकते हैं। बताइए, किस काम में मदद चाहिए?" : "I can tell you about Kaamdaar services and prices, help you find nearby Pros, start a booking, track your booking, and answer your questions on login, payment, cancellation and support. You can type or speak in Hindi or English. Please tell me, what help do you need?", suggestions: hi ? ["सेवाएँ दिखाओ", "बुकिंग कैसे करें?", "मेरी बुकिंग ट्रैक करो"] : ["Show services", "How do I book?", "Track my booking"] };


  if (greeting) {
    return {
      text: ctx.loggedIn && ctx.name
        ? hi
          ? `नमस्ते ${ctx.name}! सेवा खोजनी हो, बुक करनी हो या ट्रैक करना हो — बताइए।`
          : `Namaste ${ctx.name}! Do you want to search a service, book one, or track a booking? Please tell me.`
        : hi
          ? "नमस्ते! मैं कामदार असिस्टेंट हूँ — सेवा, रेट, बुकिंग या ट्रैकिंग पूछिए।"
          : "Namaste! I am the Kaamdaar Assistant. Please ask me about services, rates, booking or tracking.",
      suggestions: hi
        ? ["किचन सफाई बुक करें", "रेट कितने हैं?", "बुकिंग कैसे करें?"]
        : ["Book kitchen cleaning", "What are the rates?", "How do I book?"],
    };
  }

  if (wantsTrack) {
    if (!ctx.loggedIn) {
      return {
        text: hi
          ? "बुकिंग ट्रैक करने के लिए लॉगिन करना होगा — आपका फ़ोन नंबर OTP से वेरिफाई होगा।"
          : "For tracking your booking, kindly log in with your phone number and OTP.",
        action: { type: "login" },
        suggestions: hi ? ["सेवा खोजें", "रेट देखें"] : ["Search services", "View rates"],
      };
    }
    return {
      text: hi
        ? "आपकी बुकिंग डैशबोर्ड के “मेरी बुकिंग” सेक्शन में है — वहाँ चालू, आगामी और पिछली तीनों दिखती हैं। खोलूँ?"
        : "Your bookings are there in the dashboard under “My bookings” — current, upcoming and previous, all will show. Shall I open it?",
      action: { type: "track" },
    };
  }

  if (wantsLogin && !ctx.loggedIn) {
    return {
      text: hi
        ? "लॉगिन सिर्फ फ़ोन नंबर से होता है — OTP डालते ही लॉगिन।"
        : "Login is with phone number only — kindly enter the OTP and you are in.",
      action: { type: "login" },
    };
  }

  if (wantsAreas && known?.areas?.length) {
    return {
      text: hi
        ? `आपके 10 किमी के अंदर ये इलाके कवर हो रहे हैं: ${known.areas.slice(0, 6).join(", ")}. पूरी सूची होम पेज पर है।`
        : `These areas are covered within 10 km of you: ${known.areas.slice(0, 6).join(", ")}. The full list is there on the home page.`,
      action: { type: "page", href: "/#areas" },
    };
  }

  if (!providerTrouble && !wantsBookingHow && service && (wantsBook || wantsPrice || !wantsHow)) {
    const name = ctx.lang === "hi" && SERVICE_HI[service.id] ? SERVICE_HI[service.id].name : service.name;
    const dur =
      hi && SERVICE_DETAIL_HI[service.id]
        ? SERVICE_DETAIL_HI[service.id].duration
        : service.duration;
    const unitWord = (service.unit ?? "per task").replace("per ", "");
    const unitHi =
      ({ task: "काम", hour: "घंटा", visit: "विज़िट" } as Record<string, string>)[unitWord] ??
      unitWord;
    if (wantsPrice) {
      return {
        text: hi
          ? `${name} की शुरुआत ₹${service.price} प्रति ${unitHi} से होती है (${dur}).`
          : `For ${name}, the starting rate is ₹${service.price} per ${unitWord} (${service.duration}).`,
        action: { type: "service", id: service.id },
        suggestions: hi ? ["पास के प्रो दिखाएं", "बुकिंग कैसे करें?"] : ["Show nearby Pros", "How to book?"],
      };
    }
    if (wantsBook) {
      return {
        text: hi
          ? `${name} के लिए पास के वेरिफाइड प्रो दिखा रहा हूँ — तारीख और समय चुनकर बुक कर लीजिए।`
          : `I am showing verified Pros near you for ${name} — kindly pick a date and time and book.`,
        action: { type: "service", id: service.id },
      };
    }
    return {
      text: hi
        ? `${name} मिल गया — शुरुआत ₹${service.price} से, अवधि ${dur}. पास के प्रो देखें?`
        : `${name} is available — starting from ₹${service.price}, it takes ${service.duration}. Do you want to see nearby Pros?`,
      action: { type: "service", id: service.id },
    };
  }

  const cat = matchCategory(query);
  if (cat && (wantsBook || wantsPrice || wantsExplore || q === norm(cat))) {
    return {
      text: hi
        ? `${cat} की सेवाएं खोल रहा हूँ — रेट और विवरण साथ दिखेगा।`
        : `I am opening ${cat} services — you will see the rates and details also.`,
      action: { type: "search", q: cat },
    };
  }

  if (wantsBookingHow) {
    return {
      text: hi
        ? `बुकिंग आसान है:\n${[
            "1. सेवा खोजें — नाम लिखें या बोलें",
            "2. पास का प्रो चुनें, तारीख व समय तय करें",
            "3. बुकिंग कन्फर्म करें, सेवा के बाद भुगतान करें",
            "4. डैशबोर्ड से लाइव ट्रैक करें",
          ].join("\n")}`
        : `Booking is simple:\n${GUIDE.join("\n")}`,
      suggestions: hi ? ["सेवा खोजें", "अभी लॉगिन करें"] : ["Search services", "Login now"],
    };
  }

  const kb = knowledgeReply(query, hi ? "hi" : "en");
  if (kb) return { text: kb };

  if (/(ac repair|air conditioner|washing machine|microwave|geyser|tv repair|fridge repair)/i.test(query)) {
    return {
      text: hi
        ? "यह सेवा अभी हमारी सूची में नहीं दिख रही है। मिलती-जुलती सेवा ऐप में देखें, या आधिकारिक सहायता को सुझाव भेजें।"
        : "This service does not appear in our current list. Check for a similar listed service in the app, or send a suggestion through official support.",
    };
  }

  if (wantsHelp) {
    return {
      text: hi
        ? "हेल्प एंड सपोर्ट पेज पर बिलिंग, रिफंड, बुकिंग और शिकायत के विकल्प मिल जाएँगे। खोलूँ?"
        : "On the Help & Support page, you will get options for billing, refunds, bookings and complaints. Shall I open it?",
      action: { type: "page", href: "/help" },
    };
  }

  if (!isKaamdaarTopic(query)) {
    return { text: hi ? OUT_OF_SCOPE_HI : OUT_OF_SCOPE_EN };
  }

  return null; // escalate to AI
}

/** Generic fallback when neither local engine nor AI could answer. */
export function fallbackReply(lang: Lang): AssistantReply {
  return {
    text:
      lang === "hi"
        ? "इसे समझ नहीं पाया। आप सेवा का नाम बोल सकते हैं (जैसे “किचन सफाई”), या नीचे से चुन लीजिए।"
        : "I could not understand that. You can say the service name (like “kitchen cleaning”), or kindly pick one below.",
    suggestions:
      lang === "hi"
        ? ["किचन सफाई बुक करें", "रेट कितने हैं?", "मेरी बुकिंग ट्रैक करें", "बुकिंग कैसे करें?"]
        : ["Book kitchen cleaning", "What are the rates?", "Track my booking", "How do I book?"],
  };
}

/** Summary of the catalogue handed to the AI as system context. */
export function catalogueForPrompt(): string {
  return SERVICES.slice(0, 40)
    .map((s) => `${s.name} (${s.category}) — from ₹${s.price}/${s.unit}, ${s.duration}`)
    .join("\n");
}
