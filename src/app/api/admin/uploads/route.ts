/**
 * POST /api/admin/uploads — Admin uploads a provider photo or KYC document.
 * Stores the file in the `uploads` collection (Mongo in production, JSON store
 * offline) and returns a stable URL: /api/uploads/<id>.
 */
import { NextResponse } from "next/server";
import { insert, ready, uid } from "../../../../server/db";
import { isAuthed } from "../../../../lib/admin/auth";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["video/mp4", "mp4"],
  ["application/pdf", "pdf"],
]);

export async function POST(req: Request) {
  if (!(await isAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ready();
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Send the file as multipart/form-data" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "File is required" }, { status: 422 });
  if (file.size <= 0) return NextResponse.json({ error: "File is empty" }, { status: 422 });
  const mime = (file.type || "").toLowerCase();
  const limit = mime.startsWith("video/") ? MAX_VIDEO_BYTES : MAX_BYTES;
  if (file.size > limit) {
    return NextResponse.json({ error: `File is too large (max ${Math.round(limit / (1024 * 1024))} MB)` }, { status: 413 });
  }
  if (!ALLOWED.has(mime)) {
    return NextResponse.json({ error: "Only JPG, PNG, WEBP, GIF, MP4 and PDF files are allowed" }, { status: 415 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const id = uid("upl");
  await insert("uploads", {
    id,
    mime,
    name: String(file.name || "").slice(0, 160),
    size: bytes.length,
    data: bytes.toString("base64"),
  });
  return NextResponse.json({ id, url: `/api/uploads/${id}` }, { status: 201 });
}
