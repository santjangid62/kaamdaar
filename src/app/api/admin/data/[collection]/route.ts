/**
 * GET  /api/admin/data/:collection            → all rows (auth required)
 * POST /api/admin/data/:collection            → create a row (server assigns id)
 *
 * The admin panel talks to this one route for every collection in DB_DESIGN.md.
 * Only collections present in COLLECTION_PERMISSION are exposed; internal
 * collections (sessions, OTPs, idempotency keys, audit logs) stay private.
 */
import { NextResponse } from "next/server";
import { all, COLLECTIONS, insert, ready, type Collection } from "../../../../../server/db";
import { sanitizeRow } from "../../../../../server/sanitize";
import { categoryIconKey } from "../../../../../lib/service-icons";
import { isAuthed, getAdminSession } from "../../../../../lib/admin/auth";
import { recordAudit } from "../../../../../server/audit";
import { COLLECTION_PERMISSION } from "../../../../../lib/admin/permissions";
import { hasPermission } from "../../../../../lib/admin/permissions";
import { ensureProviderWallet } from "../../../../../server/wallet";
import { generateUniqueProviderQrToken } from "../../../../../server/provider-qr";
import { cleanAdminUserBody, clearAdminDataCaches, redactRow } from "../../../../../server/admin-data";
import { translateToHindi } from "../../../../../server/ai-translate";

function isCollection(value: string): value is Collection {
  return (COLLECTIONS as string[]).includes(value);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function GET(_req: Request, ctx: { params: Promise<{ collection: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { collection } = await ctx.params;
  if (!isCollection(collection)) {
    return NextResponse.json({ error: `Unknown collection: ${collection}` }, { status: 404 });
  }
  const perm = COLLECTION_PERMISSION[collection];
  if (!perm) return NextResponse.json({ error: "Forbidden: collection is internal" }, { status: 403 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, perm)) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  const rows = (await all(collection)).map((row) => redactRow(collection, row as Record<string, unknown>));
  return NextResponse.json({ collection, rows, total: rows.length });
}

export async function POST(req: Request, ctx: { params: Promise<{ collection: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { collection } = await ctx.params;
  if (!isCollection(collection)) {
    return NextResponse.json({ error: `Unknown collection: ${collection}` }, { status: 404 });
  }
  const perm = COLLECTION_PERMISSION[collection];
  if (!perm) return NextResponse.json({ error: "Forbidden: collection is internal" }, { status: 403 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, perm)) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  delete body.id;
  delete body.createdAt;
  delete body.updatedAt;

  let clean: Record<string, unknown>;
  if (collection === "adminUsers") {
    const result = cleanAdminUserBody(body);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    clean = result.clean;
  } else {
    delete body.passwordHash;
    // deny-by-default: only schema-relevant primitives are accepted, and
    // numeric fields (price, order…) must parse to real numbers
    const result = sanitizeRow(body);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    clean = result.clean;
  }
  if (Object.keys(clean).length === 0) {
    return NextResponse.json({ error: "Nothing to create" }, { status: 422 });
  }

  // Catalogue rows get a readable, URL-safe id (the site links to /services/<id>)
  // and sensible first-run defaults so a new row never breaks the frontend.
  if (collection === "services" || collection === "categories") {
    const name = typeof clean.name === "string" ? clean.name : "";
    const existing = await all(collection);
    if (name) {
      const base = slugify(name) || collection.slice(0, 3);
      let id = base;
      let n = 2;
      while (existing.some((r) => r.id === id)) id = `${base}-${n++}`;
      clean.id = id;
    }
    if (collection === "services") {
      clean.includes = Array.isArray(clean.includes) ? clean.includes : [];
      clean.excludes = Array.isArray(clean.excludes) ? clean.excludes : [];
      clean.price = typeof clean.price === "number" ? clean.price : 0;
      // Auto-derive category ID from the selected category name so admins
      // never have to type IDs by hand.
      if (typeof clean.category === "string") {
        const categoryName = clean.category.trim();
        if (categoryName) {
          const cats = await all("categories");
          const cat = cats.find((c) => String((c as { name?: string }).name ?? "").trim().toLowerCase() === categoryName.toLowerCase());
          if (cat) clean.categoryId = (cat as { id: string }).id;
        }
      }
      // Auto-derive subcategory ID when the admin does not pick one.
      if (typeof clean.subcategoryId !== "string" || !String(clean.subcategoryId).trim()) {
        if (typeof clean.category === "string") {
          const categoryName = clean.category.trim().toLowerCase();
          if (categoryName) {
            const subs = await all("subcategories");
            const matching = subs.filter((sc) => String((sc as { categoryName?: string }).categoryName ?? "").trim().toLowerCase() === categoryName);
            if (matching.length === 1) clean.subcategoryId = (matching[0] as { id: string }).id;
          }
        }
      }
      // Auto-translate the Hindi title when the admin leaves it blank.
      if (typeof clean.nameHi !== "string" || !String(clean.nameHi).trim()) {
        if (typeof clean.name === "string" && clean.name.trim()) clean.nameHi = await translateToHindi(clean.name);
      }
    }
    // display order defaults to “last” unless the admin picked one
    if (typeof clean.order !== "number") {
      clean.order =
        Math.max(0, ...existing.map((r) => Number((r as { order?: number }).order ?? 0))) + 1;
    }
    if (collection === "categories" && typeof clean.active !== "boolean") {
      clean.active = true;
    }
    // Categories created without an explicit icon still get a sensible vector
    // icon, so web and mobile render one instead of a fallback.
    if (collection === "categories" && (typeof clean.icon !== "string" || !String(clean.icon).trim())) {
      clean.icon = categoryIconKey(String(clean.name ?? ""), String(clean.name ?? ""));
    }
  }
  // Subcategories are not part of the services/categories catalogue block above,
  // but they also deserve a default icon when the admin leaves the field blank.
  if (collection === "subcategories" && (typeof clean.icon !== "string" || !String(clean.icon).trim())) {
    clean.icon = categoryIconKey(String(clean.name ?? ""), String(clean.categoryName ?? ""));
  }

  if (collection === "providers" && !String(clean.qrCode ?? "").trim()) {
    clean.qrCode = await generateUniqueProviderQrToken();
    clean.qrIssuedAt = Date.now();
  }
  const row = await insert(collection, clean);
  if (collection === "providers") await ensureProviderWallet(row.id);
  clearAdminDataCaches(collection);
  await recordAudit({ action: "created", module: collection, title: `${collection} record created`, description: String(clean.title ?? clean.name ?? clean.id ?? "New record"), reference: row.id });
  return NextResponse.json({ row: redactRow(collection, row as Record<string, unknown>) }, { status: 201 });
}
