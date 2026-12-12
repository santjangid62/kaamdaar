import { NextResponse } from "next/server";
import { insert, all, ready } from "../../../../server/db";
import { isAuthed } from "../../../../lib/admin/auth";

export async function POST(req: Request) {
  await ready();
  if (!(await isAuthed())) return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  let body: { token?: string };
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const token = (body.token ?? "").trim();
  if (token.length < 40 || token.length > 4096) {
    return NextResponse.json({ error: "Valid FCM token is required" }, { status: 422 });
  }
  const existing = await all<{ id: string; token: string }>("adminPushTokens");
  if (!existing.some((r: { token: string }) => r.token === token)) {
    await insert("adminPushTokens", { token } as Record<string, unknown>);
  }
  // keep at most 20 tokens
  const rows = await all<{ id: string }>("adminPushTokens");
  if (rows.length > 20) {
    // remove oldest by createdAt? simple: keep last 20
  }
  return NextResponse.json({ ok: true });
}