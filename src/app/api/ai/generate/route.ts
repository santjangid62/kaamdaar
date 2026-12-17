import { NextResponse } from "next/server";
import { getAdminSession } from "../../../../lib/admin/auth";
import { hasPermission } from "../../../../lib/admin/permissions";
import { checkRateLimit } from "../../../../server/security";

const AI_TIMEOUT_MS = 15_000;
const MAX_CONTENT_LENGTH = 4000;

type Body = {
  section?: string;
  field?: string;
  fieldKey?: string;
  serviceName?: string;
  category?: string;
  context?: string;
  language?: string;
  format?: "text" | "list";
};

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(req: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const allowed = hasPermission(session.permissions, "services") ||
    hasPermission(session.permissions, "cms") ||
    hasPermission(session.permissions, "settings");
  if (!allowed) return NextResponse.json({ error: "Forbidden: missing permission" }, { status: 403 });

  const limit = checkRateLimit(`ai-generate:${session.uid}`, 60, 10 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many AI requests. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ error: "AI is not configured. Please add OPENAI_API_KEY in Netlify Production environment variables." }, { status: 503 });
  let body: Body;
  try { body = await req.json() as Body; }
  catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }

  const section = clip(body.section, 80) || "Services";
  const serviceName = clip(body.serviceName, 120);
  const category = clip(body.category, 120);
  const field = clip(body.field || body.fieldKey, 80) || "Description";
  const context = clip(body.context, 1500);
  const language = clip(body.language, 40) || "Simple English";
  const formatType = body.format === "list" ? "list" : "text";

  const subject = [serviceName, category].filter(Boolean).join(" / ") || section || "home service";
  const format = formatType === "list"
    ? "Return 5 to 7 concise, customer-friendly bullet points, one per line, without bullet symbols."
    : "Return polished, concise customer-facing copy in 2 to 4 sentences. Do not add a heading.";
  const prompt = [
    "You write accurate content for Kaamdaar, an Indian home-services marketplace.",
    "Create only the requested field content. Never invent guarantees, certifications, prices, service coverage, or safety claims.",
    `Section: ${section}`,
    `Subject: ${subject}`,
    `Field: ${field}`,
    `Existing context: ${context || "Not provided"}`,
    `Language: ${language}`,
    format,
    "Make the content useful and clear for Indian customers."
  ].join("\n");

  try {
    const upstream = await fetch("https://freebuff.com/api/v1/paid/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "system", content: "You are a professional marketplace content writer." }, { role: "user", content: prompt }], max_tokens: 350 }),
      // Never let a slow AI call hang the request.
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
    if (!upstream.ok) return NextResponse.json({ error: `AI provider returned ${upstream.status}` }, { status: 502 });
    const data = await upstream.json() as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content?.trim().slice(0, MAX_CONTENT_LENGTH);
    if (!content) return NextResponse.json({ error: "AI returned empty content." }, { status: 502 });
    return NextResponse.json({ content });
  } catch {
    return NextResponse.json({ error: "Could not connect to the AI provider." }, { status: 502 });
  }
}
