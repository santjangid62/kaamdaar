import { NextResponse } from "next/server";
import { get, ready } from "../../../../../server/db";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import type { Booking } from "../../../../../lib/types";

const TERMINAL = new Set(["completed", "cancelled"]);

function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", done);
      resolve();
    }, ms);
    function done() {
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (!identity.role || !identity.accountId) {
    return NextResponse.json({ error: "A valid signed-in session is required" }, { status: 401 });
  }
  await ready();

  const booking = await get<Booking>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

  const isCustomer = identity.role === "customer" && identity.accountId === booking.userId;
  const isProvider = identity.role === "provider" &&
    (booking.providerId === identity.accountId ||
      (booking.status === "dispatched" && (booking.notifiedIds ?? []).includes(identity.accountId)));
  if (!isCustomer && !isProvider) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream({
    async start(controller) {
      const close = () => {
        if (closed) return;
        closed = true;
        try { controller.close(); } catch { /* already closed */ }
      };
      const onAbort = () => close();
      req.signal.addEventListener("abort", onAbort, { once: true });
      const send = (data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const started = Date.now();
      const maxMs = 5 * 60_000;
      if (req.signal.aborted) {
        req.signal.removeEventListener("abort", onAbort);
        close();
        return;
      }
      try {
        while (!closed && !req.signal.aborted && Date.now() - started < maxMs) {
          const current = await get<Booking>("bookings", id);
          if (!current) { send({ error: "not_found" }); break; }
          if (isProvider) {
            // The provider must never receive customer verification OTPs.
            const { startOtp: _startOtp, completeOtp: _completeOtp, additionalWorkOtp: _additionalWorkOtp, ...safeBooking } = current;
            void _startOtp; void _completeOtp; void _additionalWorkOtp;
            send({ booking: safeBooking });
          } else {
            send({ booking: current });
          }
          if (TERMINAL.has(current.status)) break;
          await wait(2000, req.signal);
        }
      } catch (error) {
        console.error("[stream] booking stream failed", error);
        send({ error: "stream_error" });
      } finally {
        req.signal.removeEventListener("abort", onAbort);
        close();
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
