import type { Metadata } from "next";
import PlacementAds from "../../components/PlacementAds";
import ServicesExplorer from "../../components/ServicesExplorer";
import ServicesHero from "../../components/ServicesHero";
import { connection } from "next/server";
import { getServices, getServiceCategories, getCategories, getSubcategories } from "../../server/catalog";
import { socialMeta } from "../../lib/seo";

export const metadata: Metadata = {
  title: "All home services with transparent starting prices",
  description:
    "Browse every Kaamdaar home service — cleaning, kitchen help, laundry, appliance repair, plumbing, electrical, carpentry and more. Verified professionals, transparent starting prices and instant or scheduled booking.",
  keywords: ["home services", "book home service online", "cleaning services", "AC service", "plumber", "electrician", "Kaamdaar services"],
  ...socialMeta({
    title: "All home services with transparent starting prices",
    description: "Browse every Kaamdaar home service with verified professionals and transparent starting prices.",
    path: "/services",
  }),
};

// reads searchParams → rendered at request time

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; cat?: string; tier?: string }>;
}) {
  const { q = "", cat = "All", tier = "" } = await searchParams;
  await connection();
  const [services, categories, categoryRecords, subcategories] = await Promise.all([
    getServices(),
    getServiceCategories(),
    getCategories(),
    getSubcategories(),
  ]);
  const category = cat === "All" || categories.includes(cat) || subcategories.some((s) => s.id === cat || s.name === cat) ? cat : "All";

  return (
    <>
      <ServicesHero />
      <div className="section-shell py-10">
      <PlacementAds placement={category !== "All" ? "category" : "services"} />
      <ServicesExplorer
        initialQuery={q}
        initialCategory={category}
        initialTier={tier === "premium" ? "premium" : tier === "regular" ? "regular" : "all"}
        services={services.filter((service) => !(service as typeof service & { parent?: string }).parent)}
        subServices={services.filter((service) => Boolean((service as typeof service & { parent?: string }).parent))}
        categories={categoryRecords}
        subcategories={subcategories}
      />
      </div>
    </>
  );
}
