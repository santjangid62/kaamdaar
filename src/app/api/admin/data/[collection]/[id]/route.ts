/**
 * PATCH /api/admin/data/:collection/:id  → update a row
 * DELETE /api/admin/data/:collection/:id → remove a row
 */
import { NextResponse } from "next/server";
import { COLLECTIONS, get, patch, ready, remove, type Collection } from "../../../../../../server/db";
import { clearSettingsCache } from "../../../../../../server/settings";
import { sanitizeRow } from "../../../../../../server/sanitize";
import { isAuthed, getAdminSession } from "../../../../../../lib/admin/auth";
import { COLLECTION_PERMISSION } from "../../../../../../lib/admin/permissions";
import { hasPermission } from "../../../../../../lib/admin/permissions";
import { recordAudit } from "../../../../../../server/audit";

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
  // permission gate for writes
  const session = await getAdminSession();
  const perm = COLLECTION_PERMISSION[collection];
  if (perm && !hasPermission(session?.permissions ?? null, perm)) {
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

  // typed against the stored row: numbers stay numbers, junk is rejected
  const existing = await get(collection, id);
  const result = sanitizeRow(body, existing);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const row = await patch(collection, id, result.clean);
  if (!row) return NextResponse.json({ error: "Row not found" }, { status: 404 });
  if (collection === "settings") clearSettingsCache();
  await recordAudit({ action: "updated", module: collection, title: `${collection} record updated`, description: id, reference: id });
  return NextResponse.json({ row });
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
  const session = await getAdminSession();
  const perm = COLLECTION_PERMISSION[collection];
  if (perm && !hasPermission(session?.permissions ?? null, perm)) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  const ok = await remove(collection, id);
  if (!ok) return NextResponse.json({ error: "Row not found" }, { status: 404 });
  if (collection === "settings") clearSettingsCache();
  await recordAudit({ action: "deleted", module: collection, title: `${collection} record deleted`, description: id, reference: id, severity: "warning" });
  return NextResponse.json({ ok: true });
}