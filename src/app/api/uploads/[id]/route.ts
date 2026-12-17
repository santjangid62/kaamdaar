/**
 * GET /api/uploads/:id — serves an uploaded provider photo or KYC document.
 * Profile photos are public; private documents require Admin, owner Provider,
 * or (police certificate only) the customer of an accepted booking.
 */
import { NextResponse } from "next/server";
import { get, ready } from "../../../../server/db";
import { checkUploadAccess } from "../../../../server/upload-access";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const access = await checkUploadAccess(req, id, { allowCustomerBooking: true, allowSigned: true });
  if (access.status === "missing") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (access.status === "unauthenticated") return NextResponse.json({ error: "Sign-in is required" }, { status: 401 });
  if (access.status === "forbidden") return NextResponse.json({ error: "You do not have access to this document" }, { status: 403 });

  const row = await get<{ id: string; mime?: string; data?: string }>("uploads", id);
  if (!row?.data || !row.mime) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const bytes = Buffer.from(row.data, "base64");
  const isPublic = access.status === "public";
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": row.mime,
      "Content-Length": String(bytes.length),
      "Cache-Control": isPublic ? "public, max-age=31536000, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(isPublic ? {} : { Vary: "Authorization, Cookie" }),
    },
  });
}
