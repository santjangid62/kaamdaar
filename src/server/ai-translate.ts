/** Small helper used by the admin data routes to auto-translate a service name. */
export async function translateToHindi(text: string): Promise<string> {
  const source = text.trim();
  if (!source) return "";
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
    });
    if (!upstream.ok) return source;
    const data = (await upstream.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content?.trim();
    return content || source;
  } catch {
    return source;
  }
}