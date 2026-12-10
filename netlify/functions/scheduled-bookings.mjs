import { createHmac } from "node:crypto";

/**
 * Netlify Scheduled Function — starts provider dispatch for scheduled bookings.
 * Runs every minute on published production deploys and calls the shared
 * Next.js API. The API itself performs the atomic booking claim in MongoDB.
 */
export const config = {
  schedule: "* * * * *",
};

export default async function scheduledBookings() {
  const baseUrl = (process.env.URL || "https://kaamdaar.netlify.app").replace(/\/+$/, "");
  const deviceSecret = process.env.DEVICE_SESSION_SECRET || "";
  const secret = process.env.CRON_SECRET || (
    deviceSecret.length >= 32
      ? createHmac("sha256", deviceSecret).update("kaamdaar:scheduled-bookings:cron:v1").digest("hex")
      : ""
  );

  if (!secret) {
    throw new Error("Configure DEVICE_SESSION_SECRET (32+ characters) or CRON_SECRET in Netlify Production.");
  }

  const response = await fetch(`${baseUrl}/api/cron/scheduled-bookings`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      Accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    throw new Error(`Scheduled booking dispatch failed with HTTP ${response.status}.`);
  }

  const result = await response.json();
  console.log(JSON.stringify({
    event: "scheduled-bookings-dispatch",
    processed: Number(result.processed) || 0,
    checkedAt: result.checkedAt || null,
  }));
}
