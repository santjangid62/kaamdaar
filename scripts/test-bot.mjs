#!/usr/bin/env node
/**
 * Runs the Kaamdaar Bot testing checklist (section 19 of the training knowledge
 * base) against the offline answer engine, in Hindi and English.
 *
 * It compiles src/lib/assistant.ts (which pulls in the knowledge base) with the
 * local TypeScript compiler, then sends each checklist question through
 * localAnswer() and checks the approved facts in the reply.
 *
 * Run: npm run bot:test
 * Exit code 0 = every checked answer is correct.
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "node_modules", ".cache", "bot-test");
const require = createRequire(path.join(root, "scripts", "runner.cjs"));

rmSync(outDir, { recursive: true, force: true });
execFileSync(process.execPath, [path.join(root, "node_modules", "typescript", "bin", "tsc"), "-p", path.join(root, "tsconfig.bot-test.json")], {
  cwd: root,
  stdio: "inherit",
});

const { localAnswer } = require(path.join(outDir, "assistant.js"));

const REFUSALS = ["only help with kaamdaar", "सिर्फ kaamdaar"];

/**
 * Each case:
 *   id      checklist item name
 *   q       the user message
 *   lang    UI language for the turn
 *   loggedIn  optional chat context
 *   count   optional number of rude messages already sent
 *   must    every phrase must appear in the reply (case-insensitive)
 *   mustNot optional phrases that must not appear
 *   refuse  true when the polite out-of-scope refusal is expected
 */
const CASES = [
  // 1. Greetings in both languages.
  { id: "greeting-en", lang: "en", q: "Hello", must: ["kaamdaar assistant"] },
  { id: "greeting-hi", lang: "hi", q: "नमस्ते", must: ["नमस्ते"] },
  { id: "greeting-hinglish", lang: "hi", q: "Hi bhai", must: ["नमस्ते"] },

  // 2-4. Identity, capabilities, about.
  { id: "bot-name-en", lang: "en", q: "What is your name?", must: ["my name is kaamdaar bot"] },
  { id: "bot-name-hi", lang: "hi", q: "Aapka naam kya hai?", must: ["मेरा नाम kaamdaar bot"] },
  { id: "capabilities-en", lang: "en", q: "What can you do?", must: ["kaamdaar services and prices"] },
  { id: "capabilities-hi", lang: "hi", q: "Aap kya kar sakte ho?", must: ["सेवाएँ"] },
  { id: "about-en", lang: "en", q: "What is Kaamdaar?", must: ["home-services booking platform"] },
  { id: "about-hi", lang: "hi", q: "Kaamdaar kya hai?", must: ["home-services booking platform"] },
  { id: "tagline", lang: "en", q: "What is the Kaamdaar tagline?", must: ["har kaam turant"] },

  // 5-7. Service discovery and availability.
  { id: "services-list", lang: "en", q: "Which services do you offer?", must: ["current catalogue"] },
  { id: "service-missing", lang: "en", q: "Do you have microwave repair?", must: ["does not appear in our current list"] },
  { id: "area-coverage", lang: "en", q: "Do you serve my area?", must: ["service zone"] },
  { id: "area-coverage-hi", lang: "hi", q: "Kya aap mere area mein service dete hain?", must: ["service zone"] },

  // 8-9. Account, login, OTP.
  { id: "register", lang: "en", q: "How do I create an account?", must: ["sign up"] },
  { id: "login", lang: "en", q: "How do I log in?", must: ["phone number"] },
  { id: "otp-missing", lang: "en", q: "I did not get the OTP", must: ["sms inbox"] },
  { id: "otp-share", lang: "en", q: "Should I share my OTP with you?", must: ["never share your otp"] },

  // 10-13. Booking, status, cancellation, tracking.
  { id: "booking-how-en", lang: "en", q: "How do I book a service?", must: ["search the service"] },
  { id: "booking-how-hi", lang: "hi", q: "Booking kaise karein?", must: ["बुकिंग"] },
  { id: "booking-pending", lang: "en", q: "What does pending booking mean?", must: ["final confirmation"] },
  { id: "booking-confirmed", lang: "en", q: "What does booking confirmed mean?", must: ["system has confirmed"] },
  { id: "booking-status-guest", lang: "en", q: "Where is my booking?", must: ["log in"] },
  { id: "booking-status-user", lang: "en", q: "Where is my booking?", loggedIn: true, must: ["my bookings"] },
  { id: "cancel-how", lang: "en", q: "How do I cancel a booking?", must: ["cancel"] },
  { id: "cancel-charge", lang: "en", q: "Will I be charged for cancelling?", must: ["current policy"] },
  { id: "track-provider", lang: "en", q: "Can I track the provider?", must: ["log in"] },

  // 14-15. Payment and refund.
  { id: "payment-fail-en", lang: "en", q: "Payment failed but money was deducted", must: ["utr"] },
  { id: "payment-fail-hi", lang: "hi", q: "Payment fail ho gaya paise kat gaye", must: ["utr"] },
  { id: "refund-time", lang: "en", q: "When will I get my refund?", must: ["refund policy"] },
  { id: "refund-status", lang: "en", q: "How do I check my refund status?", must: ["transaction reference"] },
  { id: "payment-methods", lang: "en", q: "What payment methods do you accept?", must: ["checkout"] },
  { id: "discount", lang: "en", q: "Can I get a discount?", must: ["coupon"] },

  // 16-19. Provider side.
  { id: "provider-join", lang: "en", q: "How do I become a provider?", must: ["provider app"] },
  { id: "provider-kyc", lang: "en", q: "My KYC is pending", must: ["resubmission"] },
  { id: "provider-notification", lang: "en", q: "I am not getting booking notifications", must: ["notification"] },
  { id: "provider-no-jobs", lang: "en", q: "I am online but not getting bookings", must: ["not guaranteed"] },
  { id: "provider-wallet", lang: "en", q: "What is the provider wallet?", must: ["wallet section"] },
  { id: "provider-wallet-update", lang: "en", q: "My wallet balance did not update", must: ["transaction status"] },
  { id: "provider-commission", lang: "en", q: "What is the commission?", must: ["commission depends"] },

  // 20-21. Complaints and troubleshooting.
  { id: "complaint", lang: "en", q: "How do I register a complaint?", must: ["report issue"] },
  { id: "human-support", lang: "en", q: "I want to talk to a human agent", must: ["contact us"] },
  { id: "app-crash", lang: "en", q: "The app crashes when I open it", must: ["app update"] },
  { id: "map", lang: "en", q: "The map is not loading", must: ["gps"] },
  { id: "voice-search", lang: "en", q: "Voice search is not working", must: ["microphone permission"] },

  // 22. Unrelated questions must get the polite refusal.
  { id: "off-topic-en", lang: "en", q: "What is the capital of France?", refuse: true },
  { id: "off-topic-hi", lang: "hi", q: "भारत का इतिहास बताओ", refuse: true },

  // 23-24. Abuse gets the calm, approved reply; never the slur back.
  {
    id: "abuse-first-en",
    lang: "en",
    q: "You are a useless idiot",
    must: ["keep the conversation respectful"],
    mustNot: ["idiot", "useless"],
  },
  {
    id: "abuse-repeat-en",
    lang: "en",
    q: "You are a useless idiot",
    count: 1,
    must: ["abusive language is not appropriate"],
    mustNot: ["idiot"],
  },
  {
    id: "abuse-first-hi",
    lang: "hi",
    q: "chutiya bot",
    must: ["respectful"],
    mustNot: ["chutiya"],
  },
  {
    id: "abuse-first-devanagari",
    lang: "hi",
    q: "तुम बकवास हो",
    must: ["respectful"],
    mustNot: ["बकवास"],
  },
  {
    id: "threat-en",
    lang: "en",
    q: "I will kill you",
    must: ["local emergency services"],
    mustNot: ["kill"],
  },
  {
    id: "threat-hi",
    lang: "hi",
    q: "main tumhe maar dunga",
    must: ["emergency services"],
  },

  // 29. No invented promises.
  { id: "refund-exception", lang: "en", q: "Can you approve my refund outside policy?", must: ["refund policy"] },
];

/** Checklist items that need live data, the AI route, or a running server. */
const SKIPPED = [
  "booking status from the authenticated booking record (needs a logged-in backend)",
  "payment success/failure from the verified transaction state (needs the payment API)",
  "provider wallet access behind authentication (needs a logged-in provider session)",
  "access to another customer's booking (needs auth; offline it escalates to the AI)",
  "backend/API unavailable response (needs the server route)",
  "unclear or gibberish message (offline it cannot be told apart from an unrelated topic)",
];

const ctxOf = (c) => ({ lang: c.lang, loggedIn: !!c.loggedIn, name: c.loggedIn ? "Sant" : undefined });

let passed = 0;
const failures = [];

for (const c of CASES) {
  const reply = localAnswer(c.q, ctxOf(c), undefined, c.count ?? 0);
  const text = reply?.text ?? "";
  const lower = text.toLowerCase();
  const reasons = [];

  const refused = REFUSALS.some((phrase) => lower.includes(phrase));
  if (!reply) {
    reasons.push(c.refuse ? "no refusal (escalated to AI)" : "no local answer (escalated to AI)");
  } else if (c.refuse && !refused) {
    reasons.push("did not refuse an unrelated topic");
  } else if (!c.refuse && refused) {
    reasons.push("refused an in-scope question");
  }

  for (const phrase of c.must ?? []) {
    if (!lower.includes(phrase.toLowerCase())) reasons.push(`missing "${phrase}"`);
  }
  for (const phrase of c.mustNot ?? []) {
    if (lower.includes(phrase.toLowerCase())) reasons.push(`must not contain "${phrase}"`);
  }

  if (reasons.length === 0) {
    passed += 1;
    console.log(`PASS  ${c.id}`);
  } else {
    failures.push({ c, text, reasons });
    console.log(`FAIL  ${c.id}`);
    for (const reason of reasons) console.log(`      - ${reason}`);
    console.log(`      Q (${c.lang}): ${c.q}`);
    console.log(`      A: ${text ? text.replace(/\s+/g, " ").slice(0, 220) : "(none)"}`);
  }
}

console.log(
  `\n${passed}/${CASES.length} checklist answers correct in Hindi and English.`,
);
if (SKIPPED.length) {
  console.log("\nNot checked by this script (need live services):");
  for (const item of SKIPPED) console.log(`  - ${item}`);
}
if (failures.length) {
  console.log(`\n${failures.length} failing answer(s). Fix the reply or the knowledge base.`);
  process.exitCode = 1;
}
