/**
 * GET /api/admin/:section — section rows for external clients.
 * Reads the same live builder the admin pages use (auth required).
 */
import { NextResponse } from "next/server";
import { isAuthed, getAdminSession } from "../../../../lib/admin/auth";
import { buildSection } from "../../../../server/sections";
import { SLUG_PERMISSION } from "../../../../lib/admin/permissions";
import { hasPermission } from "../../../../lib/admin/permissions";

export async function GET(_req: Request, ctx: { params: Promise<{ section: string }> }) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { section } = await ctx.params;
  const perm = SLUG_PERMISSION[section];
  if (perm) {
    const session = await getAdminSession();
    if (!hasPermission(session?.permissions ?? null, perm)) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  const def = await buildSection(section);
  if (!def) return NextResponse.json({ error: `Unknown section: ${section}` }, { status: 404 });
  return NextResponse.json({
    title: def.title,
    description: def.description,
    columns: def.columns,
    rows: def.rows,
    kpis: def.kpis ?? [],
    total: def.rows.length,
    generatedAt: new Date().toISOString(),
  });
}