/** PATCH /api/users/:id — profile update with the same validation as the UI. */
import { NextResponse } from "next/server";
import { get, patch, ready } from "../../../../server/db";
import { firebaseIdentityFromRequest } from "../../../../server/firebase-auth";
import { safeUser } from "../../../../server/public-data";
import type { User } from "../../../../lib/types";

const NAME = /^[\p{L}][\p{L}\s'.-]*$/u;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHOTO_DATA = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const PHOTO_URL = /^https:\/\/[^\s]+$/i;
const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (identity.role !== "customer" || identity.accountId !== id) {
    return NextResponse.json({ error: "You can only read your own profile" }, { status: 403 });
  }
  const user = await get<User & Record<string, unknown>>("users", id);
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
  return NextResponse.json({ user: safeUser(user) });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await ctx.params;
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (identity.role !== "customer" || identity.accountId !== id) {
    return NextResponse.json({ error: "You can only update your own profile" }, { status: 403 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const changes: Record<string, unknown> = {};
  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : undefined;
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : undefined;
  const email = typeof body.email === "string" ? body.email.trim() : undefined;

  if (firstName !== undefined) {
    if (firstName.length < 2 || firstName.length > 60 || !NAME.test(firstName)) {
      return NextResponse.json({ error: "First name must be letters only (2–60 characters)" }, { status: 422 });
    }
    changes.firstName = firstName;
  }
  if (lastName !== undefined) {
    // Last name is optional in the profile form.
    if (lastName !== "" && (lastName.length < 2 || lastName.length > 60 || !NAME.test(lastName))) {
      return NextResponse.json({ error: "Last name must be letters only (2–60 characters)" }, { status: 422 });
    }
    changes.lastName = lastName;
  }
  if (email !== undefined) {
    if (email && !EMAIL.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address" }, { status: 422 });
    }
    changes.email = email;
  }
  if (typeof body.photo === "string") {
    const photo = body.photo.trim();
    if (photo === "") {
      changes.photo = "";
    } else if (PHOTO_DATA.test(photo)) {
      const base64 = photo.slice(photo.indexOf(",") + 1);
      const bytes = Math.floor((base64.length * 3) / 4);
      if (bytes > MAX_PHOTO_BYTES) {
        return NextResponse.json({ error: "Photo must be 1.5 MB or smaller" }, { status: 422 });
      }
      changes.photo = photo;
    } else if (photo.length <= 1000 && PHOTO_URL.test(photo)) {
      changes.photo = photo;
    } else {
      return NextResponse.json({ error: "Photo must be a PNG, JPEG or WebP image" }, { status: 422 });
    }
  }

  if (typeof body.notificationsEnabled === "boolean") {
    changes.notificationsEnabled = body.notificationsEnabled;
  }
  if (Array.isArray(body.wishlist)) {
    changes.wishlist = [...new Set(body.wishlist.map((sid) => String(sid ?? "").trim()).filter(Boolean))].slice(0, 100);
  }
  if (typeof body.themePreference === "string") {
    const theme = body.themePreference.trim().toLowerCase();
    if (!["light", "dark", "system"].includes(theme)) {
      return NextResponse.json({ error: "themePreference must be light, dark or system" }, { status: 422 });
    }
    changes.themePreference = theme;
  }

  if (Object.keys(changes).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 422 });
  }
  const user = await patch<User & Record<string, unknown>>("users", id, changes);
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
  return NextResponse.json({ user: safeUser(user) });
}
