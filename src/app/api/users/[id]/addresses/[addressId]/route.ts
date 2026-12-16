/** DELETE /api/users/:id/addresses/:addressId */
import { NextResponse } from "next/server";
import { get, listWhere, remove, ready } from "../../../../../../server/db";
import { firebaseIdentityFromRequest } from "../../../../../../server/firebase-auth";

export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string; addressId: string }> },
) {
  await ready();
  const { id, addressId } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "A valid sign-in session is required" }, { status: 401 });
  if (identity.role !== "customer" || identity.accountId !== id) {
    return NextResponse.json({ error: "You can only delete your own saved addresses" }, { status: 403 });
  }
  const addr = await get<{ userId: string }>("addresses", addressId);
  if (!addr || addr.userId !== id) {
    return NextResponse.json({ error: "Address not found" }, { status: 404 });
  }
  await remove("addresses", addressId);
  const rows = await listWhere<{ userId: string }>("addresses", { userId: id }, (a) => a.userId === id);
  return NextResponse.json({ addresses: rows });
}
