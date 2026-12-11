import { NextResponse } from "next/server";
import { all, get, ready } from "../../../../../server/db";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../../server/firebase-auth";
import type { Booking } from "../../../../../lib/types";

const TERMINAL = new Set(["completed", "cancelled"]);

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  await ready();

  const booking = await get<Booking>("bookings", id);
  if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

  const [users, providers] = await Promise.all([
    all<{ id: string; phone?: string }>("users"),
    all<{ id: string; phone?: string }>("providers"),
  ]);
  const customer = users.find((u) => normalizeIndianPhone(u.phone ?? "") === identity.phone);
  const provider = providers.find((p) => normalizeIndianPhone(p.phone ?? "") === identity.phone);
  const allowed =
    (customer && customer.id === booking.userId) ||
    (provider && (booking.providerId === provider.id || (booking.notifiedIds ?? []).includes(provider.id)));
  if (!allowed) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };
      const started = Date.now();
      const maxMs = 5 * 60_000;
      try {
        while (Date.now() - started < maxMs) {
          const current = await get<Booking>("bookings", id);
          if (!current) { send({ error: "not_found" }); break; }
          send({ booking: current });
          if (TERMINAL.has(current.status)) break;
          await new Promise((r) => setTimeout(r, 2000));
        }
      } catch (error) {
        send({ error: error instanceof Error ? error.message : "stream_error" });
      } finally {
        controller.close();
      }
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
