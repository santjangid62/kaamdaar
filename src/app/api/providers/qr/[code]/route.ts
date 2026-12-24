/**
 * GET /api/providers/qr/:code — PNG of a Provider's unique verification QR.
 * Public: the QR is printed on the ID card and shown in the Provider app/web.
 */
import { NextResponse } from "next/server";
import { all, ready } from "../../../../../server/db";
import { qrPng } from "../../../../../lib/qr";
import { providerVerifyUrl } from "../../../../../server/provider-qr";
import type { Provider } from "../../../../../lib/types";

export const instant = false;

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  await ready();
  const { code } = await ctx.params;
  const token = decodeURIComponent(code).trim();
  if (!token) return NextResponse.json({ error: "QR code is required" }, { status: 400 });
  const rows = await all<Provider>("providers");
  const provider = rows.find((row) => String(row.qrCode ?? "") === token);
  if (!provider) return NextResponse.json({ error: "Provider QR not found" }, { status: 404 });

  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
  const forwardedProto = req.headers.get("x-forwarded-proto") || "";
  const requestOrigin = new URL(req.url).origin;
  const host = forwardedHost || new URL(requestOrigin).host;
  const proto = forwardedProto || (/^(localhost|127\.|192\.168\.|10\.)/.test(host) ? "http" : "https");
  const origin = `${proto}://${host}`;
  const png = qrPng(providerVerifyUrl(origin, token), 9, 3);
  return new NextResponse(new Uint8Array(png), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(png.length),
      "Cache-Control": "public, max-age=3600",
    },
  });
}
