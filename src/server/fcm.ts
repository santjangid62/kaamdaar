import { createSign } from "node:crypto";
import { get, patch } from "./db";

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

let cachedAccessToken: { value: string; expiresAt: number } | null = null;

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

async function accessToken(account: ServiceAccount): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.value;
  }
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })),
    base64url(JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })),
  ].join(".");
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const assertion = `${unsigned}.${signer.sign(account.private_key).toString("base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`Google OAuth token exchange failed: ${response.status}`);
  const data = await response.json() as { access_token: string; expires_in: number };
  cachedAccessToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

export async function sendProviderJobOffer(
  tokens: string[],
  booking: { id: string; serviceName?: string; serviceId: string; offerExpiresAt: number },
): Promise<void> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || tokens.length === 0) return;

  const account = JSON.parse(raw) as ServiceAccount;
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!account.client_email || !account.private_key || !projectId) {
    throw new Error("Firebase service account is missing required fields");
  }
  const bearer = await accessToken(account);
  const secondsLeft = Math.max(0, Math.floor((booking.offerExpiresAt - Date.now()) / 1000));
  if (secondsLeft <= 0) return;

  const message = {
    data: {
      type: "job_offer",
      bookingId: booking.id,
      expiresAt: String(booking.offerExpiresAt),
      title: "New Kaamdaar job request",
      body: `${booking.serviceName || booking.serviceId} • Accept before the offer timer ends`,
    },
    android: {
      priority: "HIGH",
      ttl: `${secondsLeft}s`,
      collapseKey: "kaamdaar_job_offer",
    },
  };

  const uniqueTokens = [...new Set(tokens.map((token) => token.trim()).filter(Boolean))];
  await Promise.all(uniqueTokens.map(async (token) => {
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${bearer}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ message: { ...message, token } }),
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      // Invalid tokens are left for the next cleanup pass; a push failure
      // must never prevent a customer booking from being created.
      console.error("[fcm] provider push failed", response.status, detail.slice(0, 500));
    }
  }));
}


/** Remove a previously displayed local job offer from the other Provider devices. */
export async function cancelProviderJobOffer(
  tokens: string[],
  bookingId: string,
): Promise<void> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || tokens.length === 0) return;
  const account = JSON.parse(raw) as ServiceAccount;
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!account.client_email || !account.private_key || !projectId) {
    throw new Error("Firebase service account is missing required fields");
  }
  const bearer = await accessToken(account);
  await Promise.all(tokens.map(async (token) => {
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${bearer}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token,
            data: { type: "job_offer_cancelled", bookingId },
            android: { priority: "HIGH", ttl: "60s", collapseKey: "kaamdaar_job_offer" },
          },
        }),
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      console.error("[fcm] provider offer cancellation failed", response.status, detail.slice(0, 500));
    }
  }));
}

/** Notify the provider (and any still ringing offer recipients) when a customer cancels. */
export async function sendProviderBookingCancelled(
  tokens: string[],
  booking: { id: string; serviceName?: string },
): Promise<void> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || tokens.length === 0) return;
  const account = JSON.parse(raw) as ServiceAccount;
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!account.client_email || !account.private_key || !projectId) {
    throw new Error("Firebase service account is missing required fields");
  }
  const bearer = await accessToken(account);
  await Promise.all([...new Set(tokens)].map(async (token) => {
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${bearer}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token,
            data: {
              type: "booking_cancelled_by_customer",
              bookingId: booking.id,
              title: "Customer cancelled the booking",
              body: `${booking.serviceName || "A service"} booking was cancelled by the customer.`,
            },
            android: { priority: "HIGH", ttl: "60s", collapseKey: `kaamdaar_booking_${booking.id}` },
          },
        }),
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      console.error("[fcm] customer cancellation push failed", response.status, detail.slice(0, 500));
    }
  }));
}


export type CustomerPushPayload = {
  type: string;
  title: string;
  body: string;
  bookingId?: string;
  ttlSeconds?: number;
};

export type CustomerPushResult = {
  tokens: number;
  sent: number;
  failed: number;
  errors: string[];
  /** Tokens that FCM rejected as unregistered or permanently invalid. */
  invalidTokens: string[];
};

/** True when an FCM error means this device token can never work again. */
function isInvalidTokenError(status: number, detail: string): boolean {
  let errorStatus = "";
  let errorCode = "";
  let message = detail;
  try {
    const parsed = JSON.parse(detail) as {
      error?: { status?: string; message?: string; details?: Array<{ errorCode?: string }> };
    };
    errorStatus = parsed.error?.status ?? "";
    message = parsed.error?.message ?? detail;
    errorCode = parsed.error?.details?.find((entry) => entry?.errorCode)?.errorCode ?? "";
  } catch {
    // Non-JSON error body: fall back to the HTTP status.
  }
  if (status === 404 || errorStatus === "NOT_FOUND" || errorCode === "UNREGISTERED") return true;
  if (errorCode === "SENDER_ID_MISMATCH") return true;
  if (
    (status === 400 || errorStatus === "INVALID_ARGUMENT" || errorCode === "INVALID_ARGUMENT") &&
    /registration token/i.test(message)
  ) {
    return true;
  }
  return false;
}

/**
 * Send a visible notification to customer devices (Android app + web).
 * The top-level `notification` block lets Android and the web service worker
 * show the alert while the app is closed; the data block carries the booking
 * id so the app can open the right booking.
 */
export async function sendCustomerPush(
  tokens: string[],
  payload: CustomerPushPayload,
): Promise<CustomerPushResult> {
  const unique = [...new Set(tokens.map((token) => token.trim()).filter(Boolean))];
  const result: CustomerPushResult = { tokens: unique.length, sent: 0, failed: 0, errors: [], invalidTokens: [] };
  if (unique.length === 0) return result;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    result.errors.push("FIREBASE_SERVICE_ACCOUNT_JSON is not configured");
    return result;
  }
  const account = JSON.parse(raw) as ServiceAccount;
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!account.client_email || !account.private_key || !projectId) {
    result.errors.push("Firebase service account is missing required fields");
    return result;
  }
  const bearer = await accessToken(account);
  const ttl = Math.max(60, Math.round(payload.ttlSeconds ?? 3600));
  const data: Record<string, string> = {
    type: payload.type,
    title: payload.title,
    body: payload.body,
  };
  if (payload.bookingId) data.bookingId = payload.bookingId;
  await Promise.all(unique.map(async (token) => {
    try {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${bearer}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: payload.title, body: payload.body },
              data,
              android: {
                priority: "HIGH",
                ttl: `${ttl}s`,
                collapseKey: payload.bookingId ? `kaamdaar_booking_${payload.bookingId}` : `kaamdaar_${payload.type}`,
                notification: {
                  channelId: "kaamdaar_updates_v1",
                  sound: "default",
                },
              },
              webpush: {
                headers: { Urgency: "high", TTL: String(ttl) },
                notification: {
                  title: payload.title,
                  body: payload.body,
                  icon: "/kaamdaar-icon.png",
                },
              },
            },
          }),
        },
      );
      if (response.ok) {
        result.sent += 1;
        return;
      }
      result.failed += 1;
      const detail = await response.text();
      result.errors.push(`${response.status} ${detail.slice(0, 200)}`);
      if (isInvalidTokenError(response.status, detail)) result.invalidTokens.push(token);
      console.error("[fcm] customer push failed", response.status, detail.slice(0, 500));
    } catch (error) {
      result.failed += 1;
      result.errors.push(error instanceof Error ? error.message : String(error));
      console.error("[fcm] customer push request failed", error);
    }
  }));
  return result;
}

/** Send a push to every saved device token of one customer. */
export async function notifyCustomerPush(
  userId: string,
  payload: CustomerPushPayload,
): Promise<CustomerPushResult> {
  if (!userId) return { tokens: 0, sent: 0, failed: 0, errors: [], invalidTokens: [] };
  const user = await get<{ id?: string; fcmTokens?: string[] }>("users", userId);
  const tokens = user?.fcmTokens ?? [];
  const result = await sendCustomerPush(tokens, payload);
  if (result.invalidTokens.length > 0) {
    // Re-read before saving so a token saved by another device is kept.
    const fresh = await get<{ id?: string; fcmTokens?: string[] }>("users", userId);
    const current = fresh?.fcmTokens ?? [];
    const invalid = new Set(result.invalidTokens);
    const kept = current.filter((token) => !invalid.has(token.trim()));
    if (kept.length !== current.length) {
      await patch("users", userId, { fcmTokens: kept });
    }
  }
  return result;
}

/** Notify a Pro that an offer expired without a response (missed booking). */
export async function sendProviderJobMissed(
  tokens: string[],
  booking: { id: string; serviceName?: string; amount?: number },
): Promise<void> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || tokens.length === 0) return;
  const account = JSON.parse(raw) as ServiceAccount;
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!account.client_email || !account.private_key || !projectId) return;
  const bearer = await accessToken(account);
  await Promise.all([...new Set(tokens)].map(async (token) => {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({
        message: {
          token,
          data: {
            type: "job_offer_missed",
            bookingId: booking.id,
            serviceName: booking.serviceName || "Service",
            amount: String(Math.round(Number(booking.amount ?? 0))),
            title: "Booking Missed",
            body: `${booking.serviceName || "Service"} booking miss ho gayi — 1 minute mein accept nahi kiya.`,
          },
          android: { priority: "HIGH", ttl: "300s", collapseKey: `kaamdaar_missed_${booking.id}` },
        },
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("[fcm] missed booking push failed", response.status, detail.slice(0, 500));
    }
  }));
}

/** Notify the assigned Pro that the customer submitted payment and needs verification. */
export async function sendProviderPaymentVerify(
  tokens: string[],
  booking: { id: string; serviceName?: string; amount?: number; method?: string },
): Promise<void> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || tokens.length === 0) return;
  const account = JSON.parse(raw) as ServiceAccount;
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!account.client_email || !account.private_key || !projectId) return;
  const bearer = await accessToken(account);
  const method = String(booking.method ?? "").toUpperCase();
  await Promise.all([...new Set(tokens)].map(async (token) => {
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            data: {
              type: "payment_verify_pending",
              bookingId: booking.id,
              title: "Customer ne payment kar diya hai",
              body: `${booking.serviceName || "Service"} · ₹${Math.round(Number(booking.amount ?? 0))} ${method} — Verify karein ki payment receive ho gaya.`,
            },
            android: { priority: "HIGH", ttl: "3600s", collapseKey: `kaamdaar_payment_${booking.id}` },
          },
        }),
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      console.error("[fcm] payment verify push failed", response.status, detail.slice(0, 500));
    }
  }));
}

/** Notify the assigned Pro when a customer changes a scheduled slot. */
export async function sendProviderOfflineReminder(
  tokens: string[],
): Promise<void> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || tokens.length === 0) return;
  const account = JSON.parse(raw) as ServiceAccount;
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!account.client_email || !account.private_key || !projectId) return;
  const bearer = await accessToken(account);
  await Promise.all([...new Set(tokens)].map(async (token) => {
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            data: {
              type: "provider_offline_reminder",
              title: "You are offline",
              body: "You are offline, and not receiving Services. Please stay online to Accept Services.",
            },
            android: { priority: "HIGH", ttl: "3600s", collapseKey: "kaamdaar_offline_reminder" },
          },
        }),
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      console.error("[fcm] offline reminder push failed", response.status, detail.slice(0, 500));
    }
  }));
}

export async function sendProviderBookingRescheduled(
  tokens: string[],
  booking: { id: string; serviceName?: string; date: string; slot: string },
): Promise<void> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw || tokens.length === 0) return;
  const account = JSON.parse(raw) as ServiceAccount;
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!account.client_email || !account.private_key || !projectId) {
    throw new Error("Firebase service account is missing required fields");
  }
  const bearer = await accessToken(account);
  await Promise.all([...new Set(tokens)].map(async (token) => {
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            data: {
              type: "scheduled_booking_rescheduled",
              bookingId: booking.id,
              title: "Scheduled booking rescheduled",
              body: `${booking.serviceName || "Service"} · ${booking.date} · ${booking.slot}`,
            },
            android: { priority: "HIGH", ttl: "300s", collapseKey: `kaamdaar_booking_${booking.id}` },
          },
        }),
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      console.error("[fcm] scheduled reschedule push failed", response.status, detail.slice(0, 500));
    }
  }));
}
