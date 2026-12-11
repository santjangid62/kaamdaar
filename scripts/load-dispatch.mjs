/**
 * Concurrency smoke test for the dispatch accept race.
 *
 * Usage (local dev, two provider sessions):
 *   API_BASE=http://127.0.0.1:3000 \
 *   BOOKING_ID=bk_xxx \
 *   TOKEN_A="provider A firebase id token" \
 *   TOKEN_B="provider B firebase id token" \
 *   node scripts/load-dispatch.mjs
 *
 * Expects exactly one 200 and one 409 from the two concurrent accepts.
 */
const base = process.env.API_BASE || "http://127.0.0.1:3000";
const bookingId = process.env.BOOKING_ID;
const tokenA = process.env.TOKEN_A;
const tokenB = process.env.TOKEN_B;

if (!bookingId || !tokenA || !tokenB) {
  console.error("Set BOOKING_ID, TOKEN_A and TOKEN_B.");
  process.exit(1);
}

async function accept(token, providerId) {
  const res = await fetch(`${base}/api/bookings/${bookingId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ patch: { status: "accepted", providerId } }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const [a, b] = await Promise.all([accept(tokenA, process.env.PROVIDER_A), accept(tokenB, process.env.PROVIDER_B)]);
console.log("A", a.status, a.body?.error || "ok");
console.log("B", b.status, b.body?.error || "ok");

const successes = [a, b].filter((r) => r.status === 200).length;
if (successes !== 1) {
  console.error(`FAIL: expected exactly 1 successful accept, got ${successes}`);
  process.exit(1);
}
console.log("PASS: exactly one provider won the accept race.");
