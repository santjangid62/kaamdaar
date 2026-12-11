import { NextResponse } from "next/server";
import { isAuthed } from "../../../lib/admin/auth";
import { snapshot } from "../../../server/metrics";

export async function GET() {
  if (!(await isAuthed())) {
    return NextResponse.json({ error: "Admin sign-in required" }, { status: 401 });
  }
  return NextResponse.json({ metrics: snapshot(), at: Date.now() });
}
