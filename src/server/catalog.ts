/** Server-side catalogue reads (used by pages and the assistant API). */
import { all, patch, ready } from "./db";
import { categoryIconKey } from "../lib/service-icons";
import type { PriceUnit, Service } from "../lib/types";

export type ServiceRow = Service & { active?: boolean; order?: number; parent?: string; bookingCount?: number };

const UNITS: PriceUnit[] = ["per task", "per hour", "per visit"];
const CACHE_TTL_MS = 30_000;

const catalogCache = new Map<string, { at: number; value: unknown }>();
const catalogInflight = new Map<string, Promise<unknown>>();

/** Drop cached catalogue data after an admin mutation or review change. */
export function clearCatalogCache(): void {
  catalogCache.clear();
  catalogInflight.clear();
}

async function cachedCatalog<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = catalogCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as T;
  const pending = catalogInflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;
  const promise = load()
    .then((value) => {
      catalogCache.set(key, { at: Date.now(), value });
      return value;
    })
    .finally(() => catalogInflight.delete(key));
  catalogInflight.set(key, promise);
  return promise;
}

/**
 * Admin-created rows can miss optional fields (older records, partial forms).
 * Normalise once, on read, so every consumer — cards, detail page, booking
 * rail, assistant — always gets a complete Service.
 */
export function normalizeService(raw: Partial<ServiceRow> & { id: string }): ServiceRow {
  const price = Number(raw.price);
  return {
    ...raw,
    id: raw.id,
    name: raw.name?.trim() || raw.id,
    category: raw.category?.trim() || "General",
    tagline: raw.tagline ?? "",
    description: raw.description ?? "",
    includes: Array.isArray(raw.includes) ? raw.includes : [],
    excludes: Array.isArray(raw.excludes) ? raw.excludes : [],
    duration: raw.duration?.trim() || "—",
    durationMinutes: Number(raw.durationMinutes) > 0 ? Number(raw.durationMinutes) : undefined,
    deliveryMode: raw.deliveryMode === "online" ? "online" : "onsite",
    price: Number.isFinite(price) && price > 0 ? price : 0,
    unit: UNITS.includes(raw.unit as PriceUnit) ? (raw.unit as PriceUnit) : "per task",
    popular: Boolean(raw.popular),
    slots: Array.isArray(raw.slots) && raw.slots.length > 0 ? raw.slots : undefined,
    icon: raw.icon || undefined,
    image: raw.image || undefined,
    active: raw.active !== false,
    order: raw.order ?? 0,
    parent: raw.parent ?? "",
  };
}

async function loadAllServices(): Promise<ServiceRow[]> {
  await ready();
  const [rows, categories, reviews] = await Promise.all([
    all<ServiceRow>("services"),
    all<{ id: string; name: string; active?: boolean }>("categories"),
    all<Record<string, unknown> & { serviceId?: string; reviewerRole?: string; serviceRating?: number }>("reviews"),
  ]);
  // Derive a real service rating from customer reviews instead of trusting a
  // stored number, so the catalogue always reflects submitted feedback.
  const ratingByService = new Map<string, { sum: number; count: number }>();
  for (const review of reviews) {
    if (review.reviewerRole !== "customer" || !review.serviceId) continue;
    const value = Number(review.serviceRating);
    if (!Number.isFinite(value) || value < 1) continue;
    const entry = ratingByService.get(String(review.serviceId)) ?? { sum: 0, count: 0 };
    entry.sum += value;
    entry.count += 1;
    ratingByService.set(String(review.serviceId), entry);
  }
  const categoryIdByName = new Map(categories.map((category) => [category.name.trim().toLowerCase(), category.id]));
  // Persist a category-matched icon on legacy/imported rows once. Admin-selected
  // icons are never overwritten; homepage and catalogue share this DB value.
  const missingIcons = rows.filter((s) => !s.icon);
  if (missingIcons.length > 0) {
    await Promise.all(missingIcons.map((s) => {
      const icon = categoryIconKey(s.name ?? s.id, s.category ?? "");
      s.icon = icon;
      return patch("services", s.id, { icon });
    }));
  }
  return rows
    .map((s) => {
      const ratingEntry = ratingByService.get(s.id);
      const derivedRating = ratingEntry ? Math.round((ratingEntry.sum / ratingEntry.count) * 10) / 10 : (s.rating ?? 0);
      const derivedCount = ratingEntry ? ratingEntry.count : (s.reviewCount ?? 0);
      const normalized = normalizeService({
        ...s,
        rating: derivedRating,
        reviewCount: derivedCount,
        icon: s.icon || categoryIconKey(s.name ?? s.id, s.category ?? ""),
      });
      return { ...normalized, categoryId: normalized.categoryId || categoryIdByName.get(normalized.category.toLowerCase()) };
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function copyService(service: ServiceRow): ServiceRow {
  return {
    ...service,
    includes: [...(service.includes ?? [])],
    excludes: [...(service.excludes ?? [])],
    slots: service.slots ? [...service.slots] : undefined,
  };
}

export async function getServices(includeHidden = false): Promise<ServiceRow[]> {
  const rows = await cachedCatalog("services:all", loadAllServices);
  return rows
    .filter((s) => includeHidden || s.active !== false)
    .map(copyService);
}

export async function getServiceById(id: string): Promise<ServiceRow | null> {
  const rows = await getServices(true);
  const row = rows.find((service) => service.id === id);
  return row ? copyService(row) : null;
}

export async function getServiceCategories(): Promise<string[]> {
  const [services, cats] = await Promise.all([getServices(), getCategories()]);
  const set = new Set(services.map((s) => s.category).filter(Boolean));
  cats.forEach((c) => set.add(c.name));
  return [...set];
}

export type CategoryRecord = { id: string; name: string; nameHi?: string; icon?: string; active?: boolean; order?: number };
export type SubcategoryRecord = { id: string; name: string; nameHi?: string; categoryId?: string; categoryName?: string; icon?: string; active?: boolean; order?: number };

async function loadCategories(): Promise<CategoryRecord[]> {
  await ready();
  const rows = await all<CategoryRecord>("categories");
  // Persist a category icon on legacy/imported rows once. Admin-selected icons
  // are never overwritten; web and mobile resolve the same DB value.
  const missingIcons = rows.filter((c) => !c.icon);
  if (missingIcons.length > 0) {
    await Promise.all(missingIcons.map((c) => {
      const icon = categoryIconKey(c.name ?? c.id, c.name ?? "");
      c.icon = icon;
      return patch("categories", c.id, { icon });
    }));
  }
  return rows
    .map((c) => (c.icon ? c : { ...c, icon: categoryIconKey(c.name ?? c.id, c.name ?? "") }))
    .filter((c) => c.active !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export async function getCategories(): Promise<CategoryRecord[]> {
  const rows = await cachedCatalog("categories", loadCategories);
  return rows.map((c) => ({ ...c }));
}

async function loadSubcategories(): Promise<SubcategoryRecord[]> {
  await ready();
  const rows = await all<SubcategoryRecord>("subcategories");
  const missingIcons = rows.filter((s) => !s.icon);
  if (missingIcons.length > 0) {
    await Promise.all(missingIcons.map((s) => {
      const icon = categoryIconKey(s.name ?? s.id, s.categoryName ?? "");
      s.icon = icon;
      return patch("subcategories", s.id, { icon });
    }));
  }
  return rows
    .map((s) => (s.icon ? s : { ...s, icon: categoryIconKey(s.name ?? s.id, s.categoryName ?? "") }))
    .filter((s) => s.active !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export async function getSubcategories(): Promise<SubcategoryRecord[]> {
  const rows = await cachedCatalog("subcategories", loadSubcategories);
  return rows.map((s) => ({ ...s }));
}
