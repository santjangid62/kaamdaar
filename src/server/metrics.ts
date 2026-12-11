/**
 * Lightweight in-process metrics for dispatch observability.
 * Counters are per-instance and reset on restart; good enough for tuning
 * the offer window and ring sizes without adding a metrics backend.
 */
const counters = new Map<string, number>();

export function inc(name: string, by = 1): void {
  counters.set(name, (counters.get(name) ?? 0) + by);
}

export function snapshot(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of counters) out[k] = v;
  return out;
}

export function reset(): void {
  counters.clear();
}
