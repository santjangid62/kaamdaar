import type { Metadata } from "next";

/** Canonical public site URL. Override with NEXT_PUBLIC_SITE_URL on a new client domain. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://kaamdaar.netlify.app").replace(/\/+$/, "");
export const SITE_NAME = "Kaamdaar";
export const SITE_TAGLINE = "Har Kaam Turant — trusted home services in minutes";
export const SITE_DESCRIPTION =
  "Book police-verified home service professionals in minutes. Cleaning, kitchen help, laundry, appliance repair, plumbing, electrical and more with transparent prices, OTP start and 3-day service support.";
export const SITE_KEYWORDS = [
  "Kaamdaar",
  "Har Kaam Turant",
  "home services India",
  "house help booking",
  "home cleaning service",
  "AC service",
  "plumber near me",
  "electrician near me",
  "kitchen cleaning",
  "deep cleaning",
  "verified home professionals",
  "online home service booking",
];

export function absoluteUrl(path = "/"): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Shared Open Graph / Twitter fields for a page. */
export function socialMeta({
  title,
  description,
  path = "/",
}: {
  title: string;
  description: string;
  path?: string;
}): Pick<Metadata, "openGraph" | "twitter" | "alternates"> {
  const url = absoluteUrl(path);
  return {
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_IN",
      url,
      title,
      description,
      images: [{ url: "/kaamdaar-logo.png", width: 800, height: 273, alt: "Kaamdaar — Har Kaam Turant" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/kaamdaar-logo.png"],
    },
  };
}

/** Organization + WebSite graph for the home page and site-wide template. */
export function organizationGraph() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: absoluteUrl("/kaamdaar-icon.png"),
        description: SITE_DESCRIPTION,
        areaServed: { "@type": "Country", name: "India" },
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          availableLanguage: ["English", "Hindi"],
        },
        sameAs: [] as string[],
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: ["en-IN", "hi-IN"],
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/services?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

export function breadcrumbGraph(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function serviceGraph(service: {
  id: string;
  name: string;
  tagline?: string;
  category?: string;
  price?: number;
  unit?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: service.name,
    serviceType: service.category || "Home service",
    description: service.tagline || `${service.name} at home by verified Kaamdaar professionals.`,
    url: absoluteUrl(`/services/${service.id}`),
    provider: { "@id": `${SITE_URL}/#organization` },
    areaServed: { "@type": "Country", name: "India" },
    availableChannel: {
      "@type": "ServiceChannel",
      serviceUrl: absoluteUrl(`/services/${service.id}`),
      servicePhone: undefined,
    },
    offers: {
      "@type": "Offer",
      priceCurrency: "INR",
      price: Number(service.price ?? 0),
      availability: "https://schema.org/InStock",
      url: absoluteUrl(`/services/${service.id}`),
    },
  };
}

export function faqGraph(faqs: Array<{ question: string; answer: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };
}
