/** Small shared security helpers: constant-time compares and in-memory rate limits. */
import { timingSafeEqual } from "node:crypto";

/** Constant-time string compare that never throws on different lengths. */
export function safeEqualText(a: string, b: string): boolean {
  const left = Buffer.from(a ?? "", "utf8");
  const right = Buffer.from(b ?? "", "utf8");
  if (left.length !== right.length) return false;
  if (left.length === 0) return false;
  return timingSafeEqual(left, right);
}

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

export type RateLimitResult = { ok: boolean; retryAfterSec: number; remaining: number };

/**
 * Fixed-window, per-key in-memory limiter. Each serverless instance counts on
 * its own; this still stops single-instance floods and brute-force bursts.
 */
export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    lastSweep = now;
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSec: 0, remaining: Math.max(0, limit - 1) };
  }
  current.count += 1;
  if (current.count > limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)), remaining: 0 };
  }
  return { ok: true, retryAfterSec: 0, remaining: Math.max(0, limit - current.count) };
}

/** Best-effort client IP from proxy headers. */
export function clientIp(req: Request): string {
  const forwarded = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim();
  const raw = forwarded || req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || "unknown";
  return raw.slice(0, 100);
}
