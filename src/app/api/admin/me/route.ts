import { NextResponse } from "next/server";
import { getAdminSession } from "../../../../lib/admin/auth";
import { all, ready } from "../../../../server/db";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ authed: false }, { status: 401 });

  let name = "";
  if (session.uid === "super") name = "Super Admin";
  else if (session.uid === "env") name = "Admin";
  else {
    try {
      await ready();
      const rows = await all<{ id: string; name?: string }>("adminUsers");
      name = rows.find((r) => r.id === session.uid)?.name ?? "";
    } catch {
      name = "";
    }
  }

  return NextResponse.json({
    authed: true,
    uid: session.uid,
    name: name || session.role || "Admin",
    email: session.email,
    role: session.role,
    permissions: session.permissions,
  });
}
