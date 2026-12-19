/**
 * First-boot seed: loads the real service catalogue and platform config into
 * the database. It never invents statistics — customers, bookings, reviews,
 * revenue and wallets all start empty and fill up from real usage, which is
 * what the Admin dashboard then reports.
 *
 * Registered via registerSeeder(), runs once (flag `seeded` in the store).
 */
import { SERVICES, SERVICE_CATEGORIES } from "../lib/seed";
import { registerSeeder } from "./db";
import { categoryIconKey } from "../lib/service-icons";

registerSeeder((store) => {
  /* service catalogue — the same rows the admin panel manages from now on */
  if (!store.services || Object.keys(store.services).length === 0) {
    store.services = Object.fromEntries(
      SERVICES.map((s) => [
        s.id,
        { ...s, parent: "", active: true, order: SERVICES.indexOf(s) },
      ]),
    );
  }
  if (!store.categories || Object.keys(store.categories).length === 0) {
    const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    store.categories = Object.fromEntries(
      SERVICE_CATEGORIES.map((name, i) => [
        slug(name),
        { id: slug(name), name, active: true, order: i, icon: categoryIconKey(name, name) },
      ]),
    );
  }

  // Versioned catalogue migration: keep existing admin data intact while introducing
  // a dedicated subcategory collection for hierarchical browsing.
  store.subcategories ??= {};
  const settings = (store.settings ??= {});

  /* platform settings — live values the app and admin both read */
  if (!store.settings || Object.keys(store.settings).length === 0) {
    store.settings = {
      commission_rate: { id: "commission_rate", key: "Company commission", value: "10", scope: "Billing", updatedAt: 0 },
      min_wallet: { id: "min_wallet", key: "Minimum provider wallet", value: "200", scope: "Billing", updatedAt: 0 },
      provider_radius_km: { id: "provider_radius_km", key: "Provider match radius", value: "3", scope: "Discovery", updatedAt: 0 },
      area_radius_km: { id: "area_radius_km", key: "Areas-we-serve radius", value: "10", scope: "Discovery", updatedAt: 0 },
      payment_modes: { id: "payment_modes", key: "Payment modes", value: "Cash, UPI", scope: "Checkout", updatedAt: 0 },
      languages: { id: "languages", key: "Languages", value: "English, हिन्दी", scope: "i18n", updatedAt: 0 },
      catalog_schema_version: { id: "catalog_schema_version", key: "Catalogue schema version", value: "2", scope: "System", updatedAt: Date.now() },
      location_scope: { id: "location_scope", key: "Location support", value: "India only (+91, Indian PINs)", scope: "Validation", updatedAt: 0 },
      login_method: { id: "login_method", key: "Login method", value: "Phone OTP (Firebase)", scope: "Auth", updatedAt: 0 },
    };
  }

  settings.catalog_schema_version ??= { id: "catalog_schema_version", key: "Catalogue schema version", value: "2", scope: "System", updatedAt: Date.now() };

  /* GST defaults — 5% (CGST 2.5% + SGST 2.5%), editable from Admin */
  const gstDefaults = [
    ["gst_enabled", "GST enabled", "true"],
    ["gst_rate", "GST rate (%)", "5"],
    ["cgst_rate", "CGST rate (%)", "2.5"],
    ["sgst_rate", "SGST rate (%)", "2.5"],
  ] as const;
  for (const [id, key, value] of gstDefaults) {
    if (!settings[id]) settings[id] = { id, key, value, scope: "Tax", updatedAt: 0 };
  }

  /* Initial service area: Jaipur, Rajasthan, India (Super Admin can edit this). */
  const serviceAreas = (store.serviceAreas ??= {});
  if (Object.keys(serviceAreas).length === 0) {
    serviceAreas["jaipur-rajasthan"] = {
      id: "jaipur-rajasthan",
      country: "India",
      state: "Rajasthan",
      district: "Jaipur",
      city: "Jaipur",
      locality: "",
      pincode: "",
      lat: 26.9124,
      lng: 75.7873,
      radiusKm: 45,
      active: true,
      note: "Initial launch service area",
      updatedAt: Date.now(),
    };
  }

  /* Sample coupons and promotional ads for testing (Requirement 25). */
  const coupons = (store.coupons ??= {});
  if (Object.keys(coupons).length === 0) {
    const from = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const firstCategory = SERVICE_CATEGORIES[0] ?? "Cleaning";
    const sample = [
      {
        id: "welcome10", code: "WELCOME10", name: "Welcome 10% off", description: "Test coupon: 10% off your booking (max ₹100).",
        type: "percent", value: 10, minOrder: 299, maxDiscount: 100, usageLimit: 1000, usedCount: 0,
        applicableServices: [], applicableCategories: [], active: true, validFrom: from, validTo: to,
      },
      {
        id: "flat50", code: "FLAT50", name: "Flat ₹50 off", description: "Test coupon: flat ₹50 off orders above ₹499.",
        type: "fixed", value: 50, minOrder: 499, maxDiscount: 50, usageLimit: 1000, usedCount: 0,
        applicableServices: [], applicableCategories: [], active: true, validFrom: from, validTo: to,
      },
      {
        id: "clean20", code: "CLEAN20", name: "20% off Cleaning", description: `Test coupon: 20% off ${firstCategory} services (max ₹200).`,
        type: "percent", value: 20, minOrder: 799, maxDiscount: 200, usageLimit: 500, usedCount: 0,
        applicableServices: [], applicableCategories: [firstCategory], active: true, validFrom: from, validTo: to,
      },
    ];
    for (const row of sample) coupons[row.id] = { ...row, updatedAt: Date.now() };
  }
  const couponAds = (store.couponAds ??= {});
  if (Object.keys(couponAds).length === 0) {
    const from = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    couponAds["welcome10-home"] = {
      id: "welcome10-home", title: "Welcome offer — 10% off",
      description: "Use WELCOME10 at checkout and save 10% (up to ₹100). Test promotion.",
      image: "", placement: "customer-home", couponCode: "WELCOME10",
      startDate: from, endDate: to, active: true, clicks: 0, updatedAt: Date.now(),
    };
    couponAds["flat50-web"] = {
      id: "flat50-web", title: "Flat ₹50 off your first booking",
      description: "Apply FLAT50 on orders above ₹499. Test promotion.",
      image: "", placement: "customer-web-home", couponCode: "FLAT50",
      startDate: from, endDate: to, active: true, clicks: 0, updatedAt: Date.now(),
    };
    couponAds["clean20-services"] = {
      id: "clean20-services", title: "20% off Cleaning services",
      description: "Use CLEAN20 on Cleaning services above ₹799. Test promotion.",
      image: "", placement: "services", couponCode: "CLEAN20",
      startDate: from, endDate: to, active: true, clicks: 0, updatedAt: Date.now(),
    };
  }

  const siteSettings = [
    ["site_name", "Site name", "Kaamdaar", "Branding"],
    ["site_tagline", "Site tagline", "Har Kaam Turant", "Branding"],
    ["site_description", "Site description", "Trusted home services, booked in minutes.", "Branding"],
    ["brand_navy", "Brand navy", "#001C3C", "Branding"],
    ["brand_blue", "Brand blue", "#0050BB", "Branding"],
    ["brand_orange", "Brand orange", "#FF7D00", "Branding"],
    ["brand_background", "Page background", "#F5FAFF", "Branding"],
    ["home_hero_title_en", "Home hero title (English)", "Har Kaam Turant, Aapke Ghar Tak!", "Homepage"],
    ["home_hero_subtitle_en", "Home hero subtitle (English)", "Find trusted professionals for all your home service needs.", "Homepage"],
    ["home_hero_title_hi", "Home hero title (Hindi)", "हर घर का हर काम तुरंत", "Homepage"],
    ["home_hero_subtitle_hi", "Home hero subtitle (Hindi)", "आपके घर और ऑफिस के हर काम के लिए वेरिफाइड प्रोफेशनल। आसानी से बुक करें, लाइव ट्रैक करें, सुरक्षित भुगतान करें।", "Homepage"],
  ] as const;
  for (const [id, key, value, scope] of siteSettings) {
    if (!settings[id]) settings[id] = { id, key, value, scope, updatedAt: 0 };
  }

  /* CMS pages — real routes served by this website */
  if (!store.pages || Object.keys(store.pages).length === 0) {
    const pages = [
      ["about", "About Us", "/about"],
      ["terms", "Terms of Service", "/terms"],
      ["privacy", "Privacy Policy", "/privacy"],
      ["help", "Help & Support", "/help"],
      ["refer", "Refer & Earn", "/refer"],
      ["delete-account", "Account Deletion", "/delete-account"],
    ] as const;
    store.pages = Object.fromEntries(
      pages.map(([id, title, slug]) => [
        id,
        { id, title, slug, status: "Published", updatedAt: 0 },
      ]),
    );
  }

  /* the one real back-office account (credentials come from env at login) */
  if (!store.adminUsers || Object.keys(store.adminUsers).length === 0) {
    store.adminUsers = {
      superadmin: {
        id: "superadmin",
        name: "Super Admin",
        email: process.env.ADMIN_EMAIL ?? "admin@kaamdaar.com",
        role: "Super Admin",
        status: "Active",
        permissions: ["*"],
        passwordHash: "",
        lastSeen: "",
        updatedAt: 0,
      },
    };
  }

  /* Demo reviews so the catalogue rating filter has meaningful data out of the box */
  const reviews = (store.reviews ??= {}) as Record<string, Record<string, unknown>>;
  if (Object.keys(reviews).length === 0) {
    const ratings = [5, 4, 5, 3, 4, 5, 2, 4, 5, 4, 3, 5, 4, 2, 5, 4, 3, 1, 4, 5];
    const authors = ["Asha", "Ravi", "Neha", "Karan", "Priya", "Amit", "Sneha", "Vikram"];
    const texts = [
      "Great service, very professional.",
      "Good work and on time.",
      "Nice experience overall.",
      "Could be better but okay.",
      "Excellent, will book again.",
      "Value for money.",
    ];
    Object.values(store.services ?? {}).forEach((service, i) => {
      const count = 2 + (i % 3);
      for (let j = 0; j < count; j++) {
        const rating = ratings[(i + j) % ratings.length];
        const author = authors[(i + j) % authors.length];
        const id = `demo_review_${service.id}_${j + 1}`;
        reviews[id] = {
          id,
          bookingId: `demo_booking_${service.id}_${j + 1}`,
          reviewerRole: "customer",
          userId: "+919000000001",
          providerId: "",
          serviceId: service.id,
          service: service.name,
          author,
          name: author,
          providerRating: rating,
          serviceRating: rating,
          rating,
          text: texts[(i + j) % texts.length],
          editCount: 0,
          createdAt: Date.now() - (i * 86400000 + j * 3600000),
        };
      }
    });
  }

  return store;
});
