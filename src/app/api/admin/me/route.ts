import { NextResponse } from "next/server";
import { getAdminSession, hasPermission } from "../../../../lib/admin/auth";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ authed: false }, { status: 401 });
  return NextResponse.json({
    authed: true,
    uid: session.uid,
    email: session.email,
    role: session.role,
    permissions: session.permissions,
  });
}