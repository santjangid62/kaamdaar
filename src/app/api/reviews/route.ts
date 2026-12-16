/** /api/reviews — one review from each party per completed booking. */
import { NextResponse } from "next/server";
import { claimReviewEdit, get, insert, listWhere, patch, ready } from "../../../server/db";
import { firebaseIdentityFromRequest } from "../../../server/firebase-auth";
import { clearCatalogCache } from "../../../server/catalog";
import type { Booking, Provider, User } from "../../../lib/types";

type ReviewDoc = Record<string, unknown> & {
  bookingId?: string;
  reviewerRole?: string;
  userId?: string;
  providerId?: string;
  serviceId?: string;
  rating?: number;
  serviceRating?: number;
  editCount?: number;
  author?: string;
  text?: string;
};

async function insertReviewOnce(doc: Record<string, unknown>) {
  try {
    return await insert("reviews", doc);
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 11000 || String(error).includes("duplicate id")) return null;
    throw error;
  }
}

async function refreshProviderRating(providerId: string): Promise<void> {
  const provider = await get<Provider>("providers", providerId);
  if (!provider) return;
  const rows = await listWhere<ReviewDoc>("reviews", { providerId }, (r) => r.providerId === providerId && r.reviewerRole === "customer");
  const own = rows.filter((r) => r.reviewerRole === "customer");
  const average = own.length ? own.reduce((sum, r) => sum + Number(r.rating ?? 0), 0) / own.length : 0;
  await patch<Provider>("providers", providerId, {
    reviews: own.slice(-100).map((r) => ({ author: r.author ?? "Customer", rating: Number(r.rating ?? 0), text: r.text ?? "" })),
    rating: Math.round(average * 10) / 10,
    reviewCount: own.length,
  });
}

async function refreshServiceRating(serviceId: string): Promise<void> {
  const service = await get<{ id: string }>("services", serviceId);
  if (!service) return;
  const rows = await listWhere<ReviewDoc>("reviews", { serviceId }, (row) => row.serviceId === serviceId && row.reviewerRole === "customer");
  const own = rows.filter((row) => row.reviewerRole === "customer" && Number(row.serviceRating) >= 1);
  const average = own.length ? own.reduce((sum, row) => sum + Number(row.serviceRating ?? 0), 0) / own.length : 0;
  await patch("services", service.id, { rating: Math.round(average * 10) / 10, reviewCount: own.length });
  clearCatalogCache();
}

export async function GET(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  if (!identity.role || !identity.accountId) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  if (identity.role === "provider") {
    const provider = await get<Provider>("providers", identity.accountId);
    if (!provider) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    const rows = await listWhere<ReviewDoc>("reviews", { providerId: provider.id }, (r) => r.providerId === provider.id);
    const authored = rows.filter((r) => r.reviewerRole === "provider" && r.providerId === provider.id);
    const customerIds = [...new Set(authored.map((r) => String(r.userId ?? "")).filter(Boolean))];
    const names = new Map<string, string>();
    await Promise.all(customerIds.map(async (id) => {
      const customer = await get<User>("users", id);
      if (customer) {
        const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ").trim();
        names.set(id, name || "Customer");
      }
    }));
    return NextResponse.json({
      reviews: rows.filter((r) => r.reviewerRole === "customer" && r.providerId === provider.id),
      authoredReviews: authored.map((r) => ({ ...r, customerName: names.get(String(r.userId ?? "")) || "Customer" })),
    });
  }
  if (identity.role === "customer") {
    const user = await get<User>("users", identity.accountId);
    if (!user) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    const rows = await listWhere<ReviewDoc>("reviews", { reviewerRole: "customer", userId: user.id }, (r) => r.reviewerRole === "customer" && r.userId === user.id);
    return NextResponse.json({ reviews: rows.filter((r) => r.reviewerRole === "customer" && r.userId === user.id) });
  }
  return NextResponse.json({ error: "Account not found" }, { status: 404 });
}

export async function PATCH(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  let body: { bookingId?: string; actorRole?: "customer" | "provider"; providerRating?: number; serviceRating?: number; customerRating?: number; text?: string };
  try { body = await req.json() as typeof body; }
  catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }
  const bookingId = String(body.bookingId ?? "");
  const actorRole = body.actorRole === "provider" ? "provider" : "customer";
  if (identity.role !== actorRole || !identity.accountId) {
    return NextResponse.json({ error: "Not your review" }, { status: 403 });
  }
  const rating = Number(actorRole === "provider" ? body.customerRating : body.providerRating);
  const serviceRating = Number(body.serviceRating);
  const text = String(body.text ?? "").trim().slice(0, 1000);
  if (!bookingId || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
      (actorRole === "customer" && (!Number.isInteger(serviceRating) || serviceRating < 1 || serviceRating > 5))) {
    return NextResponse.json({ error: "Booking and valid 1–5 star ratings are required" }, { status: 422 });
  }
  const [booking, review] = await Promise.all([
    get<Booking>("bookings", bookingId),
    get<ReviewDoc>("reviews", "review_" + bookingId + "_" + actorRole),
  ]);
  if (!booking || booking.status !== "completed" || !booking.paidAt || !review || review.reviewerRole !== actorRole) {
    return NextResponse.json({ error: "Review not found or booking is not eligible" }, { status: 404 });
  }
  if ((Number(review.editCount) || 0) >= 1) return NextResponse.json({ error: "This review has already used its one allowed edit" }, { status: 409 });
  if (actorRole === "customer") {
    if (review.userId !== identity.accountId || booking.userId !== identity.accountId) return NextResponse.json({ error: "Not your review" }, { status: 403 });
  } else {
    if (!booking.providerId || booking.providerId !== identity.accountId || review.providerId !== identity.accountId) {
      return NextResponse.json({ error: "Not your review" }, { status: 403 });
    }
  }
  const updated = await claimReviewEdit("review_" + bookingId + "_" + actorRole, {
    ...(actorRole === "customer" ? { providerRating: rating, rating, serviceRating } : { customerRating: rating, rating }),
    text, editedAt: Date.now(),
  });
  if (!updated) return NextResponse.json({ error: "This review has already used its one allowed edit" }, { status: 409 });
  if (actorRole === "customer") {
    if (booking.providerId) await refreshProviderRating(booking.providerId);
    await refreshServiceRating(booking.serviceId);
  } else {
    const customer = await get<User & { customerReviews?: Array<Record<string, unknown> & { bookingId?: string }> }>("users", booking.userId);
    if (customer) {
      const customerReviews = customer.customerReviews ?? [];
      const synced = customerReviews.map((row) => row.bookingId === bookingId
        ? { ...row, rating, text, editedAt: Date.now(), editCount: 1 }
        : row);
      await patch("users", customer.id, { customerReviews: synced });
    }
  }
  return NextResponse.json({ review: updated });
}

export async function POST(req: Request) {
  await ready();
  const identity = await firebaseIdentityFromRequest(req);
  if (!identity) return NextResponse.json({ error: "Firebase sign-in is required" }, { status: 401 });
  let body: { bookingId?: string; providerRating?: number; serviceRating?: number; customerRating?: number; text?: string; actorRole?: "customer" | "provider" };
  try { body = await req.json() as typeof body; }
  catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }

  const bookingId = String(body.bookingId ?? "");
  const actorRole = body.actorRole === "provider" ? "provider" : "customer";
  if (identity.role !== actorRole || !identity.accountId) {
    return NextResponse.json({ error: "You can only review as your own account role" }, { status: 403 });
  }
  const text = String(body.text ?? "").trim().slice(0, 1000);
  const rating = Number(actorRole === "provider" ? body.customerRating : body.providerRating);
  const serviceRating = Number(body.serviceRating);
  if (!bookingId || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
      (actorRole === "customer" && (!Number.isInteger(serviceRating) || serviceRating < 1 || serviceRating > 5))) {
    return NextResponse.json({ error: "Booking and valid 1–5 star ratings are required" }, { status: 422 });
  }

  const booking = await get<Booking>("bookings", bookingId);
  if (!booking || booking.status !== "completed" || !booking.paidAt || !booking.providerId) {
    return NextResponse.json({ error: "Ratings are available after verified work completion and payment" }, { status: 409 });
  }
  const existingReviews = await listWhere<ReviewDoc>("reviews", { bookingId }, (r) => r.bookingId === bookingId);
  if (existingReviews.some((r) => (r.reviewerRole ?? "customer") === actorRole)) {
    return NextResponse.json({ error: "You have already rated this booking" }, { status: 409 });
  }

  if (actorRole === "customer") {
    if (booking.userId !== identity.accountId) {
      return NextResponse.json({ error: "Booking not found for this customer" }, { status: 404 });
    }
    const [user, provider] = await Promise.all([
      get<User>("users", identity.accountId),
      get<Provider>("providers", booking.providerId),
    ]);
    if (!user) return NextResponse.json({ error: "Booking not found for this customer" }, { status: 404 });
    if (!provider) return NextResponse.json({ error: "Provider not found" }, { status: 404 });
    const author = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || "Customer";
    const review = await insertReviewOnce({
      // A deterministic document id makes simultaneous retries idempotent in MongoDB.
      id: "review_" + bookingId + "_customer", bookingId, reviewerRole: "customer", userId: user.id, providerId: provider.id,
      serviceId: booking.serviceId, service: booking.serviceName,
      author, name: author, providerRating: rating, serviceRating, rating,
      text, editCount: 0, createdAt: Date.now(),
    });
    if (!review) return NextResponse.json({ error: "You have already rated this booking" }, { status: 409 });
    await refreshProviderRating(provider.id);
    await refreshServiceRating(booking.serviceId);
    return NextResponse.json({ review }, { status: 201 });
  }

  if (booking.providerId !== identity.accountId) {
    return NextResponse.json({ error: "Only the assigned provider can rate this customer" }, { status: 403 });
  }
  const [provider, customer] = await Promise.all([
    get<Provider>("providers", identity.accountId),
    get<User & { customerReviews?: Array<{ bookingId: string; rating: number; text: string; service: string; providerName: string; createdAt: number }> }>("users", booking.userId),
  ]);
  if (!provider) return NextResponse.json({ error: "Only the assigned provider can rate this customer" }, { status: 403 });
  if (!customer) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  const customerReviews = customer.customerReviews ?? [];
  const review = await insertReviewOnce({
    // Keep the provider's review independently idempotent from the customer's.
    id: "review_" + bookingId + "_provider", bookingId, reviewerRole: "provider", userId: customer.id, providerId: provider.id,
    serviceId: booking.serviceId, service: booking.serviceName,
    author: provider.name, name: provider.name, customerRating: rating, rating,
    text, createdAt: Date.now(),
  });
  if (!review) return NextResponse.json({ error: "You have already rated this booking" }, { status: 409 });
  const nextCustomerReviews = [...customerReviews, {
    bookingId, rating, text, service: booking.serviceName, providerName: provider.name, createdAt: Date.now(),
  }];
  await patch("users", customer.id, { customerReviews: nextCustomerReviews.slice(-100) });
  return NextResponse.json({ review }, { status: 201 });
}
