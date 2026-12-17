/**
 * POST /api/uploads/:id/link — returns a 3-minute signed URL for a private
 * document. Only the signed-in owner Provider or an Admin can request it.
 * Used by the Provider app to open PDF documents in an external viewer.
 */
import { NextResponse } from "next/server";
import { ready } from "../../../../../server/db";
import { checkUploadAccess, signUploadUrl } from "../../../../../server/upload-access";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const access = await checkUploadAccess(req, id, { allowCustomerBooking: false, allowSigned: false });
  if (access.status === "missing") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (access.status === "unauthenticated") return NextResponse.json({ error: "Sign-in is required" }, { status: 401 });
  if (access.status === "forbidden") return NextResponse.json({ error: "You do not have access to this document" }, { status: 403 });
  return NextResponse.json({ url: signUploadUrl(id, 180), expiresInSeconds: 180 });
}
