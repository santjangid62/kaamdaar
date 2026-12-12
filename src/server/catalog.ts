/** Server-side catalogue reads (used by pages and the assistant API). */
import { all, patch, ready } from "./db";
import { categoryIconKey } from "../lib/service-icons";
import type { PriceUnit, Service } from "../lib/types";

export type ServiceRow = Service & { active?: boolean; order?: number; parent?: string };

const UNITS: PriceUnit[] = ["per task", "per hour", "per visit"];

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

export async function getServices(includeHidden = false): Promise<ServiceRow[]> {
  await ready();
  const [rows, categories] = await Promise.all([all<ServiceRow>("services"), all<{ id: string; name: string; active?: boolean }>("categories")]);
  const categoryIdByName = new Map(categories.map((category) => [category.name.trim().toLowerCase(), category.id]));
  // Persist a category-matched icon on legacy/imported rows once. Admin-selected
  // icons are never overwritten; homepage and catalogue now share this DB value.
  const missingIcons = rows.filter((s) => !s.icon);
  await Promise.all(missingIcons.map((s) =>
    patch("services", s.id, { icon: categoryIconKey(s.name ?? s.id, s.category ?? "") }),
  ));
  return rows
    .map((s) => {
      const normalized = normalizeService({
        ...s,
        icon: s.icon || categoryIconKey(s.name ?? s.id, s.category ?? ""),
      });
      return { ...normalized, categoryId: normalized.categoryId || categoryIdByName.get(normalized.category.toLowerCase()) };
    })
    .filter((s) => includeHidden || s.active !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export async function getServiceById(id: string): Promise<ServiceRow | null> {
  await ready();
  const { get } = await import("./db");
  const row = await get<ServiceRow>("services", id);
  return row ? normalizeService(row) : null;
}

export async function getServiceCategories(): Promise<string[]> {
  const services = await getServices();
  const set = new Set(services.map((s) => s.category).filter(Boolean));
  const cats = await all<{ name: string; active: boolean }>("categories");
  cats.filter((c) => c.active !== false).forEach((c) => set.add(c.name));
  return [...set];
}

export type CategoryRecord = { id: string; name: string; nameHi?: string; icon?: string; active?: boolean; order?: number };
export type SubcategoryRecord = { id: string; name: string; nameHi?: string; categoryId?: string; categoryName?: string; icon?: string; active?: boolean; order?: number };

export async function getCategories(): Promise<CategoryRecord[]> {
  await ready();
  const rows = await all<CategoryRecord>("categories");
  return rows.filter((c) => c.active !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export async function getSubcategories(): Promise<SubcategoryRecord[]> {
  await ready();
  const rows = await all<SubcategoryRecord>("subcategories");
  return rows.filter((s) => s.active !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
