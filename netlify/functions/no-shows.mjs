import { createHmac } from "node:crypto";

/**
 * Netlify Scheduled Function — closes late accepted jobs.
 * Runs every minute on published production deploys and calls the shared
 * Next.js API, which does the atomic booking transition itself.
 */
export const config = {
  schedule: "* * * * *",
};

export default async function noShowSweep() {
  const baseUrl = (process.env.URL || "https://kaamdaar.netlify.app").replace(/\/+$/, "");
  const deviceSecret = process.env.DEVICE_SESSION_SECRET || "";
  const secret = process.env.CRON_SECRET || (
    deviceSecret.length >= 32
      ? createHmac("sha256", deviceSecret).update("kaamdaar:no-shows:cron:v1").digest("hex")
      : ""
  );

  if (!secret) {
    throw new Error("Configure DEVICE_SESSION_SECRET (32+ characters) or CRON_SECRET in Netlify Production.");
  }

  const response = await fetch(`${baseUrl}/api/cron/no-shows`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      Accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    throw new Error(`No-show sweep failed with HTTP ${response.status}.`);
  }

  const result = await response.json();
  console.log(JSON.stringify({
    event: "no-show-sweep",
    checked: Number(result.checked) || 0,
    providerNoShows: Number(result.providerNoShows) || 0,
    customerNoShows: Number(result.customerNoShows) || 0,
    checkedAt: result.checkedAt || null,
  }));
}
