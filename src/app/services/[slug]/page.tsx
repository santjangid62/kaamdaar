import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import ServiceTabs from "../../../components/ServiceTabs";
import BookingBox from "../../../components/BookingBox";
import ServiceDetailHeader from "../../../components/ServiceDetailHeader";
import RelatedServices from "../../../components/RelatedServices";
import { getServiceById, getServices } from "../../../server/catalog";
import JsonLd from "../../../components/JsonLd";
import { breadcrumbGraph, faqGraph, serviceGraph, socialMeta } from "../../../lib/seo";

// The catalogue comes from the database (Admin panel), so pages render per
// request; the static shell must not freeze a snapshot of it.

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const service = await getServiceById(slug);
  if (!service) return { title: "Service not found" };
  const description =
    service.tagline ||
    `Book ${service.name} at home with verified Kaamdaar professionals. Transparent starting price, OTP-verified start and 3-day service support.`;
  return {
    title: service.name,
    description,
    keywords: [
      service.name,
      `book ${service.name}`,
      `${service.name} at home`,
      `${service.category || "home service"} near me`,
      "Kaamdaar",
    ],
    ...socialMeta({ title: `${service.name} at home`, description, path: `/services/${service.id}` }),
  };
}

// The App Shell must stay URL-independent for instant navigation: the
// params-dependent content renders inside a Suspense boundary with a
// static placeholder as its fallback.
export default function ServiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tier?: string }>;
}) {
  return (
    <Suspense fallback={<ServiceDetailSkeleton />}>
      <ServiceDetailView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function ServiceDetailSkeleton() {
  return (
    <div className="section-shell py-10" aria-hidden>
      <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
      <div className="mt-6 h-8 w-72 animate-pulse rounded bg-slate-100" />
      <div className="mt-4 h-4 w-52 animate-pulse rounded bg-slate-100" />
      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
        </div>
        <div className="h-48 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    </div>
  );
}

async function ServiceDetailView({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tier?: string }>;
}) {
  const { slug } = await params;
  const { tier: tierParam } = await searchParams;
  const service = await getServiceById(slug);
  if (!service || service.active === false) notFound();
  // Premium only counts when the catalogue has a Premium rate for this service.
  const tier: "regular" | "premium" =
    tierParam === "premium" && Number(service.premiumPrice) > 0 ? "premium" : "regular";

  const all = await getServices();
  const related = all
    .filter(
      (s) => s.id !== service.id && (s.category === service.category || s.popular),
    )
    .slice(0, 3);

  const faqs = [
    {
      question: `How much does ${service.name} cost?`,
      answer: `${service.name} starts at ₹${service.price} ${service.unit || "per task"}. The final amount is shown before you confirm the booking.`,
    },
    {
      question: `How do I book ${service.name}?`,
      answer: `Open the ${service.name} page, choose instant or scheduled booking, select your address and time slot, then confirm. A verified professional is assigned and you can track the booking live.`,
    },
    {
      question: `Are the professionals for ${service.name} verified?`,
      answer: "Yes. Kaamdaar professionals complete ID and police verification, start the job with an OTP and the booking includes 3-day service support.",
    },
  ];

  return (
    <div className="section-shell py-10">
      <JsonLd data={breadcrumbGraph([
        { name: "Home", path: "/" },
        { name: "Services", path: "/services" },
        { name: service.name, path: `/services/${service.id}` },
      ])} />
      <JsonLd data={serviceGraph(service)} />
      <JsonLd data={faqGraph(faqs)} />
      <div className="grid gap-8 lg:grid-cols-3">
        {/* left: header + tabs */}
        <div className="lg:col-span-2">
          <ServiceDetailHeader service={service} tier={tier} />

          <div className="mt-6">
            <ServiceTabs service={service} />
          </div>
        </div>

        {/* right: booking rail */}
        <aside className="lg:col-span-1">
          <BookingBox service={service} tier={tier} />
        </aside>
      </div>

      <RelatedServices services={related} />
    </div>
  );
}
