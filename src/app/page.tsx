import type { Metadata } from "next";
import { connection } from "next/server";
import HomeView from "../components/HomeView";
import { getServices } from "../server/catalog";
import { all, ready } from "../server/db";
import { isInsideJaipur } from "../lib/areas";
import type { Provider } from "../lib/types";

export const metadata: Metadata = {
  title: "Kaamdaar — Har Kaam Turant | Trusted house help in minutes",
};

// The counts and tiles come from the live database, so render at request time.
export const instant = false;

export default async function HomePage() {
  // Request-time render: the counts must never come from a prerendered shell.
  await connection();
  await ready();
  const [services, providerRows] = await Promise.all([
    getServices(),
    all<Provider>("providers"),
  ]);
  // Same coverage roster that the app shell reads from /api/providers.
  const providers = providerRows
    .filter((provider) => isInsideJaipur(provider))
    .filter((provider) => Number.isFinite(provider.lat) && Number.isFinite(provider.lng));

  return <HomeView initialServices={services} initialProviders={providers} />;
}
