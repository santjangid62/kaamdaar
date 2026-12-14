import { BOT_KNOWLEDGE } from "./botKnowledgeData";

/**
 * Offline answer engine built from the Kaamdaar Bot training knowledge base.
 * It keeps the assistant inside the approved platform answers even when the
 * AI backend is unavailable.
 */

export interface KnowledgeEntry {
  question: string;
  hi: string;
  en: string;
  section: string;
}

const STOP = new Set([
  "the", "and", "for", "you", "your", "what", "how", "why", "when", "where", "who", "which", "can", "could",
  "please", "tell", "about", "with", "this", "that", "from", "have", "has", "are", "was", "were", "will",
  "is", "it", "in", "on", "at", "to", "of", "or", "if", "do", "does", "did", "my", "me", "we", "our",
  "an", "as", "be", "been", "get", "got", "there", "here", "any", "some", "need", "want", "use", "using",
  "make", "made", "should", "would", "can", "not", "no", "yes", "also", "just", "now", "then",
  "kya", "kaise", "kab", "kahan", "mujhe", "mere", "meri", "mera", "aap", "aapka", "hai", "hain", "ho",
  "karna", "kar", "ka", "ki", "ke", "se", "mein", "ek", "koi", "batao", "batayein", "chahiye",
  "क्या", "कैसे", "कब", "कहाँ", "कहां", "मुझे", "मेरे", "मेरी", "मेरा", "आप", "आपका", "है", "हैं", "हो",
  "करना", "कर", "का", "की", "के", "से", "में", "एक", "कोई", "बताओ", "बताएं", "चाहिए", "कामदार",
]);

function clean(text: string): string {
  return text
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\\/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractLang(body: string, name: "Hindi" | "English"): string {
  const other = name === "Hindi" ? "English" : "Hindi";
  const re = new RegExp(`${name}\\**\\s*:\\**\\s*([\\s\\S]*?)(?=\\**${other}\\**\\s*:\\**\\s*|$)`, "i");
  const match = body.match(re);
  return match ? clean(match[1]) : "";
}

function parseKnowledge(): KnowledgeEntry[] {
  const entries: KnowledgeEntry[] = [];
  const text = BOT_KNOWLEDGE.replace(/\r\n/g, "\n");

  // Question blocks: "**Q: ...**" followed by Hindi and English answers.
  const qa = /\*\*Q:\s*([^\n]+?)\*\*\s*\n([\s\S]*?)(?=\n\*\*Q:|\n##\s|\n---|$)/g;
  let match: RegExpExecArray | null;
  while ((match = qa.exec(text))) {
    const question = clean(match[1]);
    const body = match[2];
    const hi = extractLang(body, "Hindi");
    const en = extractLang(body, "English");
    if (hi || en) {
      const before = text.slice(0, match.index);
      const heading = [...before.matchAll(/\n##\s+(.+)/g)].pop()?.[1] ?? "";
      entries.push({ question, hi, en, section: heading.trim() });
    }
  }

  // Bilingual table rows: | user message | Hindi answer | English answer |
  const skipSections = /intent classification|production configuration/i;
  for (const line of text.split("\n")) {
    if (!line.trim().startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => clean(cell));
    if (cells.length !== 3) continue;
    const [q, hi, en] = cells;
    if (!q || !hi || !en) continue;
    if (/^-+$/.test(q) || /user message|user issue|intent key/i.test(q)) continue;
    if (/hindi response|english response/i.test(hi)) continue;
    const before = text.slice(0, text.indexOf(line));
    const heading = [...before.matchAll(/\n##\s+(.+)/g)].pop()?.[1] ?? "";
    if (skipSections.test(heading)) continue;
    entries.push({ question: q, hi, en, section: heading.trim() });
  }

  return entries;
}

const ENTRIES = parseKnowledge();

function baseWord(word: string): string {
  if (!/^[a-z]+$/.test(word)) return word;
  if (word.length > 5 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2 && !STOP.has(word) && !/^\d+$/.test(word));
}

function hasToken(haystack: string, token: string): boolean {
  const devanagari = /[\u0900-\u097F]/.test(token);
  const words = haystack.split(/[^\p{L}\p{N}]+/u);
  if (!devanagari) {
    const target = baseWord(token);
    return words.some((word) => baseWord(word) === target);
  }
  for (const word of words) {
    if (word === token) return true;
    if (token.length >= 3 && (word.startsWith(token) || token.startsWith(word.slice(0, Math.min(4, word.length))))) {
      return true;
    }
  }
  return false;
}

const SYNONYMS: Record<string, string[]> = {
  become: ["banu", "registration", "onboarding"],
  join: ["banu", "registration", "onboarding"],
  delete: ["deletion", "hata"],
  remove: ["deletion", "hata"],
  cancel: ["cancellation", "radd"],
  refund: ["refund", "paise"],
  track: ["tracking", "status"],
  complaint: ["complaint", "shikayat"],
  price: ["price", "rate"],
  cost: ["price", "rate"],
  reschedule: ["change", "date", "time"],
  charge: ["charge", "price"],
  instantly: ["turant", "immediately"],
  immediately: ["turant", "instantly"],
  rate: ["rating", "review", "feedback"],
  rating: ["rating", "review", "feedback"],
  review: ["rating", "review", "feedback"],
};

function scoreEntry(entry: KnowledgeEntry, query: string, qTokens: string[]): number {
  const question = entry.question.toLowerCase();
  const answers = `${entry.hi} ${entry.en}`.toLowerCase();
  let score = 0;
  if (query.length >= 4 && question.includes(query)) score += 8;
  const questionWords = question.split(/[^\p{L}\p{N}]+/u);
  for (const token of qTokens) {
    if (questionWords.includes(token)) score += 4;
    else if (hasToken(question, token)) score += 3;
    else if (hasToken(answers, token)) score += 1;
    const extra = SYNONYMS[token];
    if (extra) {
      for (const alt of extra) {
        if (question.includes(alt)) score += 3;
        else if (answers.includes(alt)) score += 1;
      }
    }
  }
  return score;
}

const ROMAN_HINDI =
  /\b(kya|kyun|kaise|kab|kahan|mujhe|mere|meri|mera|aap|tum|hai|hain|ho|karna|batao|chahiye|kitna|kitne|kitni|kaam|paise|paisa|nahi|karo|karun|milega|hoga|kaun|kisne|banaya|wala|wali)\b/i;

/** Pick the reply language from the user's own message. */
export function replyLangFor(message: string, fallback: "en" | "hi"): "en" | "hi" {
  if (/[\u0900-\u097F]/.test(message)) return "hi";
  if (ROMAN_HINDI.test(message)) return "hi";
  return fallback;
}

export const OUT_OF_SCOPE_HI =
  "माफ़ कीजिए, मैं सिर्फ Kaamdaar की सेवाओं, बुकिंग और ऐप से जुड़े सवालों में मदद कर सकता हूँ। 😊 क्या मैं सेवा, बुकिंग या ऐप से जुड़ी किसी जानकारी में मदद कर सकता हूँ?";
export const OUT_OF_SCOPE_EN =
  "Sorry, I can only help with Kaamdaar services, bookings and app-related questions. 😊 Can I help you with a service, a booking or the app?";

export function knowledgeReply(message: string, lang: "en" | "hi"): string | null {
  const query =
    message.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const qTokens = tokens(query);
  if (!qTokens.length) return null;
  lang = replyLangFor(message, lang);

  let best: { entry: KnowledgeEntry; score: number } | null = null;
  for (const entry of ENTRIES) {
    const score = scoreEntry(entry, query, qTokens);
    if (!best || score > best.score) best = { entry, score };
  }
  if (!best || best.score < 3) return null;

  const answer = lang === "hi" ? best.entry.hi || best.entry.en : best.entry.en || best.entry.hi;
  return answer || null;
}

/** Approved KB excerpts handed to the AI as source-of-truth context. */
export function knowledgeForPrompt(message: string, lang: "en" | "hi"): string {
  const query = message.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const qTokens = tokens(query);
  const ranked = ENTRIES.map((entry) => ({ entry, score: scoreEntry(entry, query, qTokens) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  if (!ranked.length) return "";
  return ranked
    .map(({ entry }) => {
      const answer = lang === "hi" ? entry.hi || entry.en : entry.en || entry.hi;
      return `Q: ${entry.question}\nA: ${answer}`;
    })
    .join("\n\n");
}

export const BOT_SCOPE_RULES =
  "You are the official Kaamdaar Bot. Help only with Kaamdaar: its services, catalogue, booking flow and status, " +
  "accounts and login, payments/refunds under policy, complaints, ratings, provider onboarding, privacy/security and app troubleshooting. " +
  "Politely refuse unrelated topics (general knowledge, news, coding lessons, homework, medical or financial advice, jokes) and redirect to Kaamdaar. " +
  "Follow the approved knowledge base wording and facts. Never invent prices, availability, provider details, ETAs, booking/payment/refund status, wallet balances, commission, support contacts or policy terms. " +
  "Never ask for OTP, password, UPI PIN, CVV or card details; never reveal another user's data. " +
  "Reply in the user's language: Hindi, English or Hinglish, in simple short sentences.";
