/**
 * The signed-in Pro's own roster record — the bridge between an OTP login
 * (users table) and the provider row that dispatch matches against.
 *
 * GET  /api/providers/me?phone=+919876543210  → { provider } | { provider: null }
 * POST /api/providers/me  { phone, name, services, city, lat, lng, experience }
 *      → creates the row on first registration, then keeps it in sync.
 *
 * Admin still owns verification (KYC + verified badge) in the dashboard.
 */
import { NextResponse } from "next/server";
import { all, get, insert, patch, ready } from "../../../../server/db";
import type { Provider } from "../../../../lib/types";
import { firebaseIdentityFromRequest, normalizeIndianPhone } from "../../../../server/firebase-auth";
import { isPointServiceable, SERVICE_UNAVAILABLE_MESSAGE } from "../../../../server/service-areas";
import { ensureProviderWallet } from "../../../../server/wallet";
import { safeOwnProvider } from "../../../../server/public-data";
import { generateUniqueProviderQrToken } from "../../../../server/provider-qr";
import { PROVIDER_SUSPENDED_MESSAGE, syncProviderInactivity } from "../../../../server/provider-inactivity";
import type { Booking } from "../../../../lib/types";

/** Last 10 digits — tolerates +91, spaces and dashes. */
function digits(phone: string): string {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length > 10 ? d.slice(-10) : d;
}

function validPhone(phone: string): boolean {
  const d = digits(phone);
  return /^[6-9][0-9]{9}$/.test(d);
}

async function findByPhone(phone: string): Promise<Provider | null> {
  const want = digits(phone);
  if (!want) return null;
  const rows = await all<Provider & { phone?: string }>("providers");
  return rows.find((p) => digits(p.phone ?? "") === want) ?? null;
}

async function findOwnProvider(identity: { phone: string; role?: string; accountId?: string }): Promise<Provider | null> {
  if (identity.role === "provider" && identity.accountId) {
    const direct = await get<Provider>("providers", identity.accountId);
    if (direct && normalizeIndianPhone(direct.phone ?? "") === identity.phone) return direct;
  }
  return findByPhone(identity.phone);
}

export async function GET(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (identity.role !== "provider") return NextResponse.json({ error: "Provider sign-in is required" }, { status: 403 });
  const phone = new URL(req.url).searchParams.get("phone") ?? identity.phone;
  if (normalizeIndianPhone(phone) !== identity.phone || !validPhone(phone)) {
    return NextResponse.json({ error: "Valid Indian mobile is required" }, { status: 422 });
  }
  let provider = await findOwnProvider(identity);
  if (provider) {
    provider = (await syncProviderInactivity(provider)) as Provider;
    // Keep the completed-jobs counter in sync with real completed bookings so
    // the profile never shows 0 jobs after a job is completed.
    try {
      const completed = (await all<Booking>("bookings")).filter(
        (b) => b.providerId === provider!.id && b.status === "completed",
      ).length;
      if (completed > Number(provider.jobs ?? 0)) {
        provider = (await patch<Provider>("providers", provider.id, { jobs: completed })) ?? provider;
      }
    } catch {
      // Non-fatal: count refresh retries on the next call.
    }
    await ensureProviderWallet(provider.id);
  }
  const safe = provider
    ? safeOwnProvider(provider as Provider & Record<string, unknown>)
    : (provider as Provider & Record<string, unknown> | null);
  return NextResponse.json({ provider: safe });
}

export async function POST(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  let body: Partial<Provider> & { phone?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const phone = identity.phone;
  if ((body.phone && normalizeIndianPhone(body.phone) !== identity.phone) || !validPhone(phone)) {
    return NextResponse.json({ error: "Valid Indian mobile is required" }, { status: 422 });
  }

  const name = String(body.name ?? "").trim().slice(0, 100);
  const city = String(body.city ?? "").trim().slice(0, 100);
  if (name.length < 2) {
    return NextResponse.json({ error: "Name is required" }, { status: 422 });
  }
  if (!city) {
    return NextResponse.json({ error: "City / area is required" }, { status: 422 });
  }

  const services = Array.isArray(body.services)
    ? [...new Set(body.services.map((s) => `${s}`.trim()).filter(Boolean))].slice(0, 50)
    : [];
  if (services.length === 0) {
    return NextResponse.json({ error: "Pick at least one service" }, { status: 422 });
  }

  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "A valid current location is required" }, { status: 422 });
  }
  if (!(await isPointServiceable({ lat, lng, city }))) {
    return NextResponse.json({ error: SERVICE_UNAVAILABLE_MESSAGE, code: "OUTSIDE_SERVICE_AREA" }, { status: 422 });
  }
  const experience = Number(body.experience ?? 0);

  const existing = await findOwnProvider(identity);
  const data = {
    name,
    phone,
    services,
    city,
    lat,
    lng,
    experience: Number.isFinite(experience) ? Math.max(0, experience) : 0,
  };

  if (existing) {
    const updated = await patch<Provider>("providers", existing.id, data);
    await ensureProviderWallet(existing.id);
    return NextResponse.json({ provider: updated ? safeOwnProvider(updated as Provider & Record<string, unknown>) : null });
  }

  const created = await insert("providers", {
    ...data,
    // Every new Provider gets a unique, one-time QR token automatically.
    qrCode: await generateUniqueProviderQrToken(),
    qrIssuedAt: Date.now(),
    // new Pros start unverified — admin approves them in KYC queue
    rating: 0,
    jobs: 0,
    verified: false,
    policeVerified: false,
    hourlyRate: 0,
    reviewCount: 0,
    reviews: [],
    kycStatus: "Pending",
    status: "Offline",
    availabilityStatus: "offline",
    availabilityUpdatedAt: Date.now(),
  } as unknown as Record<string, unknown>);

  await ensureProviderWallet(created.id);
  return NextResponse.json({ provider: safeOwnProvider(created as unknown as Provider & Record<string, unknown>) }, { status: 201 });
}

export async function PATCH(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (identity.role !== "provider") return NextResponse.json({ error: "Provider sign-in is required" }, { status: 403 });
  let body: { availabilityStatus?: string };
  try { body = await req.json() as typeof body; }
  catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }
  if (body.availabilityStatus !== "available" && body.availabilityStatus !== "offline") {
    return NextResponse.json({ error: "Choose available or offline status" }, { status: 422 });
  }
  let provider = await findOwnProvider(identity) as (Provider & { status?: string }) | null;
  if (!provider) return NextResponse.json({ error: "Provider profile not found" }, { status: 404 });
  provider = (await syncProviderInactivity(provider)) as typeof provider;
  if (provider.status === "blocked") return NextResponse.json({ error: "Provider account is blocked" }, { status: 403 });
  if (provider.status === "suspended") {
    return NextResponse.json({ error: PROVIDER_SUSPENDED_MESSAGE, code: "PROVIDER_INACTIVE_SUSPENDED" }, { status: 403 });
  }
  if (body.availabilityStatus === "available" && !provider.verified) {
    return NextResponse.json({ error: "KYC approval is required before receiving jobs" }, { status: 403 });
  }
  if (body.availabilityStatus === "available" && (provider as Provider & { activeBookingId?: string }).activeBookingId) {
    return NextResponse.json({ error: "Complete or cancel your active job before going online for new requests" }, { status: 409 });
  }
  const updated = await patch<Provider>("providers", provider.id, {
    availabilityStatus: body.availabilityStatus,
    status: body.availabilityStatus === "available" ? "Online" : "Offline",
    availabilityUpdatedAt: Date.now(),
  });
  return NextResponse.json({ provider: updated ? safeOwnProvider(updated as Provider & Record<string, unknown>) : null });
}
