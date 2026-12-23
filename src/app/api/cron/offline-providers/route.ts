import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { all, patch, ready, uid, insert } from "../../../../server/db";
import type { Provider } from "../../../../lib/types";
import { sendProviderOfflineReminder } from "../../../../server/fcm";
import { safeEqualText } from "../../../../server/security";

export async function GET(req: Request) {
  const deviceSecret = process.env.DEVICE_SESSION_SECRET || "";
  const secret = process.env.CRON_SECRET || (
    deviceSecret.length >= 32
      ? createHmac("sha256", deviceSecret).update("kaamdaar:offline-providers:cron:v1").digest("hex")
      : ""
  );
  const authorization = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqualText(authorization, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await ready();
  const now = Date.now();
  const TWO_HOURS = 2 * 60 * 60 * 1000;
  const providers = await all<Provider & { fcmTokens?: string[]; offlineReminderSentAt?: number; availabilityUpdatedAt?: number }>("providers");
  const due = providers.filter((provider) => {
    if (provider.availabilityStatus !== "offline") return false;
    const offlineSince = Number(provider.availabilityUpdatedAt ?? 0);
    if (!offlineSince || now - offlineSince < TWO_HOURS) return false;
    const remindedAt = Number(provider.offlineReminderSentAt ?? 0);
    // Only remind once per offline period.
    if (remindedAt && remindedAt >= offlineSince) return false;
    return true;
  });

  let reminded = 0;
  for (const provider of due) {
    const tokens = provider.fcmTokens ?? [];
    try {
      await sendProviderOfflineReminder(tokens);
    } catch (error) {
      console.error("[cron] offline reminder push failed", error);
    }
    try {
      await insert("notifications", {
        id: uid("ntf"),
        type: "provider_offline_reminder",
        title: "You are offline",
        message: "You are offline, and not receiving Services. Please stay online to Accept Services.",
        providerId: provider.id,
        readAt: null,
        createdAt: now,
        platform: "Provider reminder",
      });
    } catch (error) {
      console.error("[cron] offline reminder notification insert failed", error);
    }
    try {
      await patch("providers", provider.id, { offlineReminderSentAt: now });
    } catch (error) {
      console.error("[cron] offline reminder timestamp update failed", error);
    }
    reminded += 1;
  }
  return NextResponse.json({ reminded, checkedAt: now });
}