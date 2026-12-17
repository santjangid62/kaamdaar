/** Small helper used by the admin data routes to auto-translate a service name. */
const MAX_INPUT_LENGTH = 120;
const MAX_OUTPUT_LENGTH = 200;
const TIMEOUT_MS = 8000;
const DEVANAGARI = /[\u0900-\u097F]/;

export async function translateToHindi(text: string): Promise<string> {
  const source = text.trim().slice(0, MAX_INPUT_LENGTH);
  if (!source) return "";
  // Already written in Hindi: nothing to translate.
  if (DEVANAGARI.test(source)) return source;
  const key = process.env.OPENAI_API_KEY;
  if (!key) return source;
  try {
    const upstream = await fetch("https://freebuff.com/api/v1/paid/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "You translate short English service names into natural Hindi. Return only the Hindi translation, no explanation, no quotes." },
          { role: "user", content: source },
        ],
        max_tokens: 80,
      }),
      // Never let a slow AI call hold up an admin save request.
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!upstream.ok) return source;
    const data = (await upstream.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content
      ?.trim()
      .replace(/^["'“”`]+|["'“”`]+$/g, "")
      .trim();
    return content && content.length <= MAX_OUTPUT_LENGTH ? content : source;
  } catch {
    // Translation is optional: fall back to the English name if AI is slow or down.
    return source;
  }
}
