import { createHmac } from "node:crypto";

export const config = {
  schedule: "0 * * * *",
};

export default async function offlineProviders() {
  const baseUrl = (process.env.URL || "https://kaamdaar.netlify.app").replace(/\/+$/, "");
  const deviceSecret = process.env.DEVICE_SESSION_SECRET || "";
  const secret = process.env.CRON_SECRET || (
    deviceSecret.length >= 32
      ? createHmac("sha256", deviceSecret).update("kaamdaar:offline-providers:cron:v1").digest("hex")
      : ""
  );
  if (!secret) throw new Error("Configure DEVICE_SESSION_SECRET or CRON_SECRET.");
  const response = await fetch(`${baseUrl}/api/cron/offline-providers`, {
    method: "GET",
    headers: { Authorization: `Bearer ${secret}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`Offline provider reminder failed with HTTP ${response.status}.`);
  const result = await response.json();
  console.log(JSON.stringify({ event: "offline-providers-reminder", reminded: Number(result.reminded) || 0, checkedAt: result.checkedAt || null }));
}
EOF