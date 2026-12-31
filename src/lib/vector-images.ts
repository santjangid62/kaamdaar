/**
 * Vector (SVG) illustrations used across the customer website.
 * All artwork lives in /public/vector so every screen shows crisp,
 * relevant vector images at any size, with no real photos.
 */

export const HERO_SLIDES: Array<{ src: string; alt: string; altHi: string; title: string; titleHi: string }> = [
  {
    src: "/vector/hero-cleaning.svg",
    title: "Home cleaning",
    titleHi: "घर की सफाई",
    alt: "Kaamdaar cleaning professional mopping a bright living room",
    altHi: "कामदार क्लीनिंग प्रोफेशनल घर की सफाई करते हुए",
  },
  {
    src: "/vector/hero-repair.svg",
    title: "Repairs",
    titleHi: "रिपेयर",
    alt: "Kaamdaar electrician and plumber repairing a home",
    altHi: "कामदार इलेक्ट्रिशियन और प्लंबर घर की मरम्मत करते हुए",
  },
  {
    src: "/vector/hero-tracking.svg",
    title: "Live tracking",
    titleHi: "लाइव ट्रैकिंग",
    alt: "Live booking tracking map with a verified Kaamdaar professional",
    altHi: "वेरिफाइड कामदार प्रो के साथ लाइव बुकिंग ट्रैकिंग मैप",
  },
];

const TILES = {
  cleaning: "/vector/services/cleaning.svg",
  kitchen: "/vector/services/kitchen.svg",
  laundry: "/vector/services/laundry.svg",
  appliances: "/vector/services/appliances.svg",
  repair: "/vector/services/repair.svg",
  beauty: "/vector/services/beauty.svg",
  care: "/vector/services/care.svg",
  other: "/vector/services/default.svg",
} as const;

/** Pick the most relevant vector tile for a service from its id, name and category. */
export function serviceVectorImage(service: {
  id?: string;
  name?: string;
  nameHi?: string;
  category?: string;
  icon?: string;
}): string {
  const text = `${service.id ?? ""} ${service.name ?? ""} ${service.nameHi ?? ""} ${service.category ?? ""} ${service.icon ?? ""}`.toLowerCase();
  if (/hair|salon|beaut|makeup|spa|mehndi|bridal|groom|scissor/.test(text)) return TILES.beauty;
  if (/baby|child|nanny|elder|care|patient|patient/.test(text)) return TILES.care;
  if (/kitchen|cook|chef|utensil|tiffin|food/.test(text)) return TILES.kitchen;
  if (/laundry|iron|cloth|wash|dry clean|shirt|wardrobe/.test(text)) return TILES.laundry;
  if (/ac\b|air condition|fridge|refrigerator|tv\b|television|microwave|oven|geyser|water heater|washing machine|appliance|fan\b/.test(text)) return TILES.appliances;
  if (/plumb|electric|wiring|paint|carpent|furniture|repair|door|lock|tap|switch|light|cctv/.test(text)) return TILES.repair;
  if (/clean|sweep|mop|dust|bathroom|housekeeping|hourly/.test(text)) return TILES.cleaning;
  return TILES.other;
}
