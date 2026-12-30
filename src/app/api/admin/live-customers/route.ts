import { NextResponse } from "next/server";
import { isAuthed, getAdminSession } from "../../../../lib/admin/auth";
import { hasPermission } from "../../../../lib/admin/permissions";
import { getLiveCustomers } from "../../../../server/live-customers";

export async function GET() {
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  const session = await getAdminSession();
  if (!hasPermission(session?.permissions ?? null, "customers")) {
    return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });
  }
  const data = await getLiveCustomers();
  return NextResponse.json(data);
}
