/**
 * PATCH /api/admin/data/:collection/:id  → update a row
 * DELETE /api/admin/data/:collection/:id → remove a row
 */
import { NextResponse } from "next/server";
import { COLLECTIONS, all, get, patch, ready, remove, type Collection } from "../../../../../../server/db";
import { sanitizeRow } from "../../../../../../server/sanitize";
import { categoryIconKey } from "../../../../../../lib/service-icons";
import { isAuthed, getAdminSession } from "../../../../../../lib/admin/auth";
import { COLLECTION_PERMISSION } from "../../../../../../lib/admin/permissions";
import { hasPermission } from "../../../../../../lib/admin/permissions";
import { recordAudit } from "../../../../../../server/audit";
import { cleanAdminUserBody, clearAdminDataCaches, redactRow } from "../../../../../../server/admin-data";
import { translateToHindi } from "../../../../../../server/ai-translate";
import { refundCancelledBookingRewards, settleCompletedBookingRewards } from "../../../../../../server/rewards";
import type { Booking } from "../../../../../../lib/types";

function isCollection(value: string): value is Collection {
  return (COLLECTIONS as string[]).includes(value);
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ collection: string; id: string }> },
) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { collection, id } = await ctx.params;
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

  const existing = await get(collection, id);
  let clean: Record<string, unknown>;
  if (collection === "adminUsers") {
    const result = cleanAdminUserBody(body);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    clean = result.clean;
  } else {
    delete body.passwordHash;
    // typed against the stored row: numbers stay numbers, junk is rejected
    const result = sanitizeRow(body, existing);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    clean = result.clean;
  }
  if (Object.keys(clean).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 422 });
  }

  // Keep categories/subcategories from ending up icon-less if the admin clears
  // the field: fall back to the same heuristic used on create.
  if (collection === "categories" && (!clean.icon || String(clean.icon).trim() === "")) {
    clean.icon = categoryIconKey(String(clean.name ?? existing?.name ?? ""), String(clean.name ?? existing?.name ?? ""));
  }
  if (collection === "subcategories" && (!clean.icon || String(clean.icon).trim() === "")) {
    clean.icon = categoryIconKey(String(clean.name ?? existing?.name ?? ""), String(clean.categoryName ?? existing?.categoryName ?? ""));
  }
  if (collection === "services") {
    if (typeof clean.category === "string") {
      const categoryName = clean.category.trim();
      if (categoryName) {
        const cats = await all("categories");
        const cat = cats.find((c) => String((c as { name?: string }).name ?? "").trim().toLowerCase() === categoryName.toLowerCase());
        if (cat) clean.categoryId = (cat as { id: string }).id;
      }
    }
    if (typeof clean.subcategoryId !== "string" || !String(clean.subcategoryId).trim()) {
      const catName = typeof clean.category === "string" ? clean.category.trim().toLowerCase() : String(existing?.category ?? "").trim().toLowerCase();
      if (catName) {
        const subs = await all("subcategories");
        const matching = subs.filter((sc) => String((sc as { categoryName?: string }).categoryName ?? "").trim().toLowerCase() === catName);
        if (matching.length === 1) clean.subcategoryId = (matching[0] as { id: string }).id;
      }
    }
    if (typeof clean.nameHi === "string" && !clean.nameHi.trim()) {
      const fallbackName = typeof clean.name === "string" ? clean.name.trim() : "";
      const fallback = fallbackName || String(existing?.name ?? "");
      if (fallback.trim()) clean.nameHi = await translateToHindi(fallback);
    }
  }

  // Keep the provider's legacy `status` field and the dispatch-facing
  // `availabilityStatus` field in sync when an admin edits either one.
  if (collection === "providers") {
    // The unique QR token is server-owned and generated only once.
    delete clean.qrCode;
    delete clean.qrIssuedAt;
    if (typeof clean.status === "string") {
      clean.availabilityStatus = clean.status === "Online" ? "available" : "offline";
    } else if (typeof clean.availabilityStatus === "string") {
      clean.status = clean.availabilityStatus === "available" ? "Online" : "Offline";
    }
  }

  const row = await patch(collection, id, clean);
  if (!row) return NextResponse.json({ error: "Row not found" }, { status: 404 });
  if (collection === "bookings" && existing && row.status !== existing.status) {
    const before = String(existing.status ?? "");
    try {
      if (row.status === "cancelled" && before !== "completed") {
        await refundCancelledBookingRewards(row as unknown as Booking);
      } else if (row.status === "completed" && before !== "cancelled") {
        await settleCompletedBookingRewards(row as unknown as Booking);
      }
    } catch (error) {
      console.error("[rewards] admin booking status settlement failed", error);
    }
  }
  clearAdminDataCaches(collection);
  await recordAudit({ action: "updated", module: collection, title: `${collection} record updated`, description: id, reference: id });
  return NextResponse.json({ row: redactRow(collection, row as Record<string, unknown>) });
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ collection: string; id: string }> },
) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  const { collection, id } = await ctx.params;
  if (!isCollection(collection)) {
    return NextResponse.json({ error: `Unknown collection: ${collection}` }, { status: 404 });
  }
  const perm = COLLECTION_PERMISSION[collection];
  if (!perm) return NextResponse.json({ error: "Forbidden: collection is internal" }, { status: 403 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, perm)) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  const ok = await remove(collection, id);
  if (!ok) return NextResponse.json({ error: "Row not found" }, { status: 404 });
  clearAdminDataCaches(collection);
  await recordAudit({ action: "deleted", module: collection, title: `${collection} record deleted`, description: id, reference: id, severity: "warning" });
  return NextResponse.json({ ok: true });
}
