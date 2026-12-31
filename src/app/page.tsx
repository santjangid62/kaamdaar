import type { Metadata } from "next";
import { connection } from "next/server";
import HomeView from "../components/HomeView";
import { getServices } from "../server/catalog";
import { all, ready } from "../server/db";
import { isPointServiceable } from "../server/service-areas";
import { getStats } from "../server/stats";
import type { Provider } from "../lib/types";
import { publicProvider } from "../server/public-data";
import JsonLd from "../components/JsonLd";
import { faqGraph, SITE_DESCRIPTION, socialMeta } from "../lib/seo";

export const metadata: Metadata = {
  title: "Kaamdaar — Har Kaam Turant | Trusted home services in minutes",
  description: SITE_DESCRIPTION,
  ...socialMeta({
    title: "Kaamdaar — Har Kaam Turant | Trusted home services in minutes",
    description: SITE_DESCRIPTION,
    path: "/",
  }),
};

const HOME_FAQS = [
  {
    question: "How do I book a home service on Kaamdaar?",
    answer: "Search or pick a service, choose instant or scheduled booking, select your address and time slot, then confirm. Kaamdaar assigns a verified professional and you can track the booking live.",
  },
  {
    question: "Are Kaamdaar professionals verified?",
    answer: "Yes. Every professional completes ID and police verification before receiving jobs. You get an OTP-verified start and 3-day service support.",
  },
  {
    question: "What services can I book?",
    answer: "Home cleaning, kitchen help, laundry and ironing, appliance repair, AC service, plumbing, electrical work, carpentry, painting, beauty and care services with transparent starting prices.",
  },
  {
    question: "Can I book a service for a later date?",
    answer: "Yes. Choose the scheduled option while booking and pick a future date and time slot.",
  },
];

// The counts and tiles come from the live database, so render at request time.

export default async function HomePage() {
  // Request-time render: the counts must never come from a prerendered shell.
  await connection();
  await ready();
  const [services, providerRows, stats] = await Promise.all([
    getServices(),
    all<Provider>("providers"),
    // Server-render the live counters so the first HTML never shows "—".
    getStats().catch(() => null),
  ]);
  // Same coverage roster that the app shell reads from /api/providers.
  // Only public fields go to the client; phones, tokens and live GPS are stripped.
  const serviceableIds = new Set<string>();
  await Promise.all(providerRows.map(async (provider) => {
    if (Number.isFinite(provider.lat) && Number.isFinite(provider.lng) &&
      await isPointServiceable({ lat: provider.lat, lng: provider.lng })) serviceableIds.add(provider.id);
  }));
  const providers = providerRows
    .filter((provider) => serviceableIds.has(provider.id))
    .map((provider) => publicProvider(provider as Provider & Record<string, unknown>));

  return (
    <>
      <JsonLd data={faqGraph(HOME_FAQS)} />
      <HomeView initialServices={services} initialProviders={providers} initialStats={stats} />
    </>
  );
}
