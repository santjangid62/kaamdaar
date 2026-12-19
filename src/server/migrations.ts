/**
 * One-time, idempotent data migrations for existing databases.
 * Guarded by a schema marker in settings so Admin deletions are never undone.
 */
import { get, insert, patch, upsert } from "./db";

const MARKER = "billing_schema_version";

export async function runMigrations(): Promise<void> {
  const marker = await get<{ value?: string }>("settings", MARKER);
  if (String(marker?.value ?? "") === "1") return;

  const now = Date.now();
  const gstDefaults: Array<[string, string, string]> = [
    ["gst_enabled", "GST enabled", "true"],
    ["gst_rate", "GST rate (%)", "5"],
    ["cgst_rate", "CGST rate (%)", "2.5"],
    ["sgst_rate", "SGST rate (%)", "2.5"],
  ];
  for (const [id, key, value] of gstDefaults) {
    const existing = await get("settings", id);
    if (!existing) {
      await upsert("settings", id, { key, value, scope: "Tax", updatedAt: now });
    }
  }

  // Jaipur is the initial active service area. Only add it when the admin has
  // not created any area yet — never resurrect areas an admin later deleted.
  const areas = await import("./db").then((m) => m.all<Record<string, unknown>>("serviceAreas"));
  if (areas.length === 0) {
    await insert("serviceAreas", {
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
    });
  }

  const db = await import("./db");
  const coupons = await db.all<Record<string, unknown>>("coupons");
  if (coupons.length === 0) {
    const from = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const sample = [
      {
        id: "welcome10", code: "WELCOME10", name: "Welcome 10% off",
        description: "Test coupon: 10% off your booking (max ₹100).",
        type: "percent", value: 10, minOrder: 299, maxDiscount: 100, usageLimit: 1000, usedCount: 0,
        applicableServices: [], applicableCategories: [], active: true, validFrom: from, validTo: to,
      },
      {
        id: "flat50", code: "FLAT50", name: "Flat ₹50 off",
        description: "Test coupon: flat ₹50 off orders above ₹499.",
        type: "fixed", value: 50, minOrder: 499, maxDiscount: 50, usageLimit: 1000, usedCount: 0,
        applicableServices: [], applicableCategories: [], active: true, validFrom: from, validTo: to,
      },
      {
        id: "clean20", code: "CLEAN20", name: "20% off Cleaning",
        description: "Test coupon: 20% off selected category services (max ₹200).",
        type: "percent", value: 20, minOrder: 799, maxDiscount: 200, usageLimit: 500, usedCount: 0,
        applicableServices: [], applicableCategories: ["Cleaning"], active: true, validFrom: from, validTo: to,
      },
    ];
    for (const row of sample) {
      const { id, ...fields } = row;
      await insert("coupons", { id, ...fields });
    }
  }

  const ads = await db.all<Record<string, unknown>>("couponAds");
  if (ads.length === 0) {
    const from = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    await insert("couponAds", {
      id: "welcome10-home", title: "Welcome offer — 10% off",
      description: "Use WELCOME10 at checkout and save 10% (up to ₹100). Test promotion.",
      image: "", placement: "customer-home", couponCode: "WELCOME10",
      startDate: from, endDate: to, active: true, clicks: 0,
    });
    await insert("couponAds", {
      id: "flat50-web", title: "Flat ₹50 off your booking",
      description: "Apply FLAT50 on orders above ₹499. Test promotion.",
      image: "", placement: "customer-web-home", couponCode: "FLAT50",
      startDate: from, endDate: to, active: true, clicks: 0,
    });
    await insert("couponAds", {
      id: "clean20-services", title: "20% off selected services",
      description: "Use CLEAN20 on eligible services above ₹799. Test promotion.",
      image: "", placement: "services", couponCode: "CLEAN20",
      startDate: from, endDate: to, active: true, clicks: 0,
    });
  }

  await insert("settings", { id: MARKER, key: "Billing schema version", value: "1", scope: "System" }).catch(
    async () => { await patch("settings", MARKER, { value: "1" }); },
  );
}
