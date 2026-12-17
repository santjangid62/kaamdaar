/**
 * GET /api/uploads/:id — serves an uploaded provider photo / KYC document.
 * The id is an unguessable random token; files are immutable once uploaded.
 */
import { NextResponse } from "next/server";
import { get, ready } from "../../../../server/db";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  if (!/^upl_[a-z0-9]+$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const row = await get<{ id: string; mime?: string; data?: string; name?: string }>("uploads", id);
  if (!row?.data || !row.mime) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const bytes = Buffer.from(row.data, "base64");
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": row.mime,
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
