import { createSign } from "node:crypto";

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

  await Promise.all(tokens.map(async (token) => {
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
