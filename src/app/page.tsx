import type { Metadata } from "next";
import { connection } from "next/server";
import HomeView from "../components/HomeView";
import { getServices } from "../server/catalog";
import { all, ready } from "../server/db";
import { isPointServiceable } from "../server/service-areas";
import { getStats } from "../server/stats";
import type { Provider } from "../lib/types";
import { publicProvider } from "../server/public-data";

export const metadata: Metadata = {
  title: "Kaamdaar — Har Kaam Turant | Trusted house help in minutes",
};

// The counts and tiles come from the live database, so render at request time.
export const instant = false;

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

  return <HomeView initialServices={services} initialProviders={providers} initialStats={stats} />;
}
