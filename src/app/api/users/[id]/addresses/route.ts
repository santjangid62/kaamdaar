/**
 * Addresses of a user. POST upserts (existing id updates, new id inserts) and
 * always returns the full list so the UI can replace its state in one step.
 */
import { NextResponse } from "next/server";
import { insert, listWhere, patch, ready, uid } from "../../../../../server/db";
import { firebaseIdentityFromRequest } from "../../../../../server/firebase-auth";
import { isValidIndianPin } from "../../../../../lib/validation";
import type { Address } from "../../../../../lib/types";

async function ownsUser(req: Request, userId: string): Promise<boolean> {
  const identity = await firebaseIdentityFromRequest(req);
  return Boolean(identity && identity.role === "customer" && identity.accountId === userId);
}

async function listFor(userId: string): Promise<Address[]> {
  return listWhere<Address & { userId: string }>(
    "addresses",
    { userId },
    (address) => address.userId === userId,
  );
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  if (!(await ownsUser(req, id))) return NextResponse.json({ error: "Not authorized to view these addresses" }, { status: 403 });
  return NextResponse.json({ addresses: await listFor(id) });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id: userId } = await ctx.params;
  if (!(await ownsUser(req, userId))) return NextResponse.json({ error: "Not authorized to change these addresses" }, { status: 403 });
  let body: Partial<Address>;
  try {
    body = (await req.json()) as Partial<Address>;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const line1 = String(body.line1 ?? "").trim().slice(0, 200);
  const line2 = String(body.line2 ?? "").trim().slice(0, 200);
  const city = String(body.city ?? "").trim().slice(0, 100);
  const pin = String(body.pincode ?? "").replace(/\D/g, "");

  if (line1.length < 3) return NextResponse.json({ error: "Flat / building / street is required" }, { status: 422 });
  if (city.length < 2) return NextResponse.json({ error: "Enter a valid city / area name" }, { status: 422 });
  if (!isValidIndianPin(pin)) {
    return NextResponse.json({ error: "Enter a valid 6-digit Indian PIN code" }, { status: 422 });
  }

  const existing = await listFor(userId);
  const updating = Boolean(body.id && body.id !== "live" && existing.some((a) => a.id === body.id));
  if (!updating && existing.length >= 5) {
    return NextResponse.json({ error: "You can save a maximum of 5 addresses." }, { status: 409 });
  }
  const addressId = updating ? String(body.id) : uid("addr");
  const isFirst = existing.length === 0;
  const makeDefault = body.isDefault === true || isFirst;
  const lat = typeof body.lat === "number" && Number.isFinite(body.lat) && Math.abs(body.lat) <= 90 ? body.lat : undefined;
  const lng = typeof body.lng === "number" && Number.isFinite(body.lng) && Math.abs(body.lng) <= 180 ? body.lng : undefined;

  const record: Address & { userId: string } = {
    id: addressId,
    userId,
    label: String(body.label ?? "Home").trim().slice(0, 40) || "Home",
    line1,
    line2,
    city,
    pincode: pin,
    lat,
    lng,
    isDefault: makeDefault,
    state: String(body.state ?? "").trim().slice(0, 80) || undefined,
    area: String(body.area ?? "").trim().slice(0, 100) || undefined,
  };

  if (makeDefault) {
    for (const a of existing.filter((x) => x.id !== addressId && x.isDefault)) {
      await patch("addresses", a.id, { isDefault: false });
    }
  }
  if (updating) {
    await patch("addresses", addressId, record as unknown as Record<string, unknown>);
  } else {
    await insert("addresses", record as unknown as Record<string, unknown>);
  }
  return NextResponse.json({ addresses: await listFor(userId) });
}
