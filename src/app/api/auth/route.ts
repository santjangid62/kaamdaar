/**
 * Firebase Phone Auth verification and account resolution for web + Flutter.
 * Firebase is the sole OTP authority; MongoDB stores application accounts.
 */
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { find, get, insert, patch, ready, remove, upsert } from "../../../server/db";
import type { Provider, User } from "../../../lib/types";
import { createUserRegisteredNotification } from "../../../server/notifications";
import { firebaseIdentityFromRequest, normalizeIndianPhone, verifyFirebasePhoneToken } from "../../../server/firebase-auth";
import { createDeviceSession, createWebSessionToken, deviceConflictMessage, getActiveDeviceSession } from "../../../server/device-sessions";
import { recordAudit } from "../../../server/audit";
import { devOtpCode, devPhoneLoginError } from "../../../server/dev-auth";
import { migrateLegacyBlockedIfNeeded, refreshAccountStatus, type CustomerAccount } from "../../../server/suspension";
import { checkRateLimit, clientIp, safeEqualText } from "../../../server/security";
import { safeOwnProvider, safeUser } from "../../../server/public-data";
import { applyReferralForNewUser } from "../../../server/referrals";

const PHONE_RE = /^\+91[6-9]\d{9}$/;

function referralCode(phone: string): string {
  return `KDM${phone.replace(/\D/g, "").slice(-4)}`;
}

export async function POST(req: Request) {
  await ready();
  const ip = clientIp(req);
  const authLimit = checkRateLimit(`auth:${ip}`, 60, 10 * 60_000);
  if (!authLimit.ok) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(authLimit.retryAfterSec) } },
    );
  }
  let body: {
    action?: string;
    phone?: string;
    idToken?: string;
    role?: string;
    platform?: "web" | "mobile_app";
    otp?: string;
    deviceId?: string;
    deviceName?: string;
    referralCode?: string;
    locationLabel?: string;
    latitude?: number;
    longitude?: number;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const platform = body.platform === "web" ? "web" : "mobile_app";
  const role: "customer" | "provider" = body.role === "provider" ? "provider" : "customer";

  let phone = normalizeIndianPhone(body.phone ?? "");
  let verifiedUid = "";

  if (body.action === "qa_verify") {
    // Explicit preview-only QA path. Production remains Firebase-only because
    // these env vars are configured solely for the named Preview branch.
    if (process.env.QA_MOBILE_AUTH_ENABLED !== "true" ||
        !process.env.QA_MOBILE_AUTH_SECRET ||
        !process.env.QA_MOBILE_TEST_OTP_SHA256 ||
        !(process.env.QA_MOBILE_CUSTOMER_PHONE_HASHES || process.env.QA_MOBILE_CUSTOMER_PHONE_HASH) ||
        !(process.env.QA_MOBILE_PROVIDER_PHONE_HASHES || process.env.QA_MOBILE_PROVIDER_PHONE_HASH)) {
      return NextResponse.json({ error: "QA mobile login is not enabled on this backend" }, { status: 403 });
    }
    const phoneHash = createHash("sha256").update(phone).digest("hex");
    const expectedPhoneHashes = (body.role === "customer"
      ? process.env.QA_MOBILE_CUSTOMER_PHONE_HASHES || process.env.QA_MOBILE_CUSTOMER_PHONE_HASH
      : body.role === "provider"
        ? process.env.QA_MOBILE_PROVIDER_PHONE_HASHES || process.env.QA_MOBILE_PROVIDER_PHONE_HASH
        : "")?.split(/[\s,]+/).filter(Boolean) ?? [];
    const otpHash = createHash("sha256").update(body.otp ?? "").digest("hex");
    if (!phone || !expectedPhoneHashes.includes(phoneHash) ||
        !safeEqualText(otpHash, process.env.QA_MOBILE_TEST_OTP_SHA256) ||
        (body.role !== "customer" && body.role !== "provider")) {
      return NextResponse.json({ error: "Invalid QA phone number or test OTP" }, { status: 401 });
    }
    verifiedUid = `qa:${body.role}:${phone}`;
  } else if (body.action === "dev_verify") {
    // Dev-only local login (web dashboard testing without Firebase SMS).
    // Impossible on a deployed site: the server flag must be on AND the request
    // must arrive on a loopback host (localhost / 127.0.0.1), never a public
    // domain or forwards from a proxy.
    const devLoginError = devPhoneLoginError(req);
    if (devLoginError) {
      return NextResponse.json({ error: devLoginError.error }, { status: devLoginError.status });
    }
    const expectedOtp = devOtpCode();
    if (!expectedOtp || !safeEqualText((body.otp ?? "").trim(), expectedOtp)) {
      return NextResponse.json({ error: "Invalid dev OTP" }, { status: 401 });
    }
    if (!phone) {
      return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
    }
    verifiedUid = `dev:${role}:${phone}`;
  } else if (body.action === "send_otp") {
    if (!phone) {
      return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
    }
    if (role === "provider") {
      const found = await find<Provider & { id: string; phone?: string; status?: string }>(
        "providers",
        (p) => normalizeIndianPhone(p.phone ?? "") === phone,
      );
      if (!found[0]) {
        return NextResponse.json(
          { error: "You are not Registered with Kaamdaar as Provider" },
          { status: 403 },
        );
      }
    }
    // One account = one phone. Before sending any OTP, check whether the same
    // number is still logged in on another phone. If it is, stop here so the
    // second phone shows the "already logged in" popup instead of an OTP box.
    if (platform === "mobile_app" && body.deviceId?.trim()) {
      let accountId = "";
      if (role === "provider") {
        const own = await find<Provider & { id: string }>(
          "providers",
          (p) => normalizeIndianPhone(p.phone ?? "") === phone,
        );
        accountId = own[0]?.id ?? "";
      } else {
        const own = await find<User & { id: string }>(
          "users",
          (u) => normalizeIndianPhone(u.phone ?? "") === phone,
        );
        accountId = own[0]?.id ?? "";
      }
      if (accountId) {
        const active = await getActiveDeviceSession(role, accountId);
        if (active && active.deviceId !== body.deviceId.trim()) {
          return NextResponse.json({
            code: "DEVICE_ALREADY_ACTIVE",
            error: deviceConflictMessage(active),
            existingDevice: {
              deviceName: active.deviceName || "Unknown device",
              location: active.locationLabel || "Location unavailable",
              locationAt: active.locationAt ?? null,
              loginAt: active.loginAt ?? 0,
            },
          }, { status: 409 });
        }
      }
    }
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpId = `${role}:${phone}`;
    await upsert("loginOtps" as never, otpId, {
      phone,
      role,
      otp,
      createdAt: Date.now(),
      expiresAt: Date.now() + 5 * 60 * 1000,
    } as Record<string, unknown>);
    // Contact number is saved in DB on first login (verify step creates the
    // customer record). Returning the OTP lets the client show it on screen
    // without Firebase SMS during this testing phase.
    return NextResponse.json({ otp, expiresInSec: 300 });
  } else if (body.action === "verify_profile_otp") {
    // Confirms an OTP for a profile change on the already signed-in device.
    // It checks the code only and does not create or replace a device session.
    if (role !== "customer" || !phone) {
      return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
    }
    const identity = await firebaseIdentityFromRequest(req);
    if (!identity || identity.role !== "customer" || normalizeIndianPhone(identity.phone ?? "") !== phone) {
      return NextResponse.json({ error: "Sign in to your account to verify this OTP" }, { status: 401 });
    }
    const otpId = `customer:${phone}`;
    const record = await get<{ id: string; otp?: string; expiresAt?: number }>(
      "loginOtps" as never,
      otpId,
    );
    if (!record || !record.otp || !safeEqualText((body.otp ?? "").trim(), String(record.otp)) ||
        Number(record.expiresAt ?? 0) < Date.now()) {
      return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
    }
    await remove("loginOtps" as never, record.id);
    return NextResponse.json({ verified: true });
  } else if (body.action === "verify_otp") {
    if (!phone) {
      return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
    }
    const otpId = `${role}:${phone}`;
    const record = await get<{ id: string; phone?: string; role?: string; otp?: string; expiresAt?: number }>(
      "loginOtps" as never,
      otpId,
    );
    if (!record || !record.otp || !safeEqualText((body.otp ?? "").trim(), String(record.otp)) ||
        Number(record.expiresAt ?? 0) < Date.now()) {
      return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
    }
    await remove("loginOtps" as never, record.id);
    verifiedUid = `otp:${role}:${phone}`;
  } else if (body.action === "verify") {
    if (!body.idToken) {
      return NextResponse.json({ error: "A valid Firebase verification token is required" }, { status: 401 });
    }
    try {
      const identity = await verifyFirebasePhoneToken(body.idToken);
      if (phone && phone !== identity.phone) {
        return NextResponse.json({ error: "Verified mobile number does not match" }, { status: 401 });
      }
      phone = identity.phone;
      verifiedUid = identity.uid;
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Phone verification failed";
      try {
        await recordAudit({
          actor: role,
          action: "login",
          module: "Authentication",
          title: "Firebase phone verification failed",
          description: `platform=${platform}; role=${role}; reason=${reason.slice(0, 220)}`,
          severity: "warning",
        });
      } catch (auditError) {
        console.error("[audit] phone verification failure log could not be saved", auditError);
      }
      return NextResponse.json({ error: reason }, { status: 401 });
    }
  } else {
    return NextResponse.json({ error: "Unsupported authentication action" }, { status: 410 });
  }

  if (!PHONE_RE.test(phone)) {
    return NextResponse.json({ error: "A valid Indian mobile number is required" }, { status: 400 });
  }

  const issueMobileSession = async (role: "customer" | "provider", accountId: string) => {
    if (body.platform !== "mobile_app") return { sessionToken: undefined as string | undefined, response: null as NextResponse | null };
    if (!body.deviceId?.trim()) return { sessionToken: undefined, response: NextResponse.json({ error: "App installation ID is required. Please update the app." }, { status: 400 }) };
    try {
      const result = await createDeviceSession({
        accountId, role, phone, uid: verifiedUid || `phone:${phone}`,
        deviceId: body.deviceId.trim(),
        deviceName: (body.deviceName || "Mobile device").trim().slice(0, 100),
        ...(body.locationLabel ? { locationLabel: body.locationLabel.trim().slice(0, 180) } : {}),
        ...(Number.isFinite(body.latitude) ? { latitude: body.latitude } : {}),
        ...(Number.isFinite(body.longitude) ? { longitude: body.longitude } : {}),
      });
      if ("conflict" in result) {
        const d = result.conflict.existingDevice;
        const message = deviceConflictMessage({
          deviceName: d.deviceName,
          locationLabel: d.location,
          locationAt: d.locationAt,
          loginAt: d.loginAt,
        });
        return { sessionToken: undefined, response: NextResponse.json({ ...result.conflict, error: message }, { status: 409 }) };
      }
      return { sessionToken: result.token, response: null };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown device-session failure";
      const configFailure = reason.includes("DEVICE_SESSION_SECRET");
      console.error("[auth] device session could not be created", {
        role, accountId, failure: configFailure ? "DEVICE_SESSION_SECRET_INVALID" : "DEVICE_SESSION_STORAGE_OR_SIGNING_FAILURE",
        message: reason.slice(0, 180),
      });
      return {
        sessionToken: undefined,
        response: NextResponse.json({
          error: configFailure
            ? "Secure device login is not configured correctly. Please contact support."
            : "Secure device login is temporarily unavailable. Please try again later.",
          code: configFailure ? "DEVICE_SESSION_CONFIG" : "DEVICE_SESSION_UNAVAILABLE",
        }, { status: 503 }),
      };
    }
  };

  if (body.role === "provider") {
    const found = await find<Provider & { id: string; phone?: string; status?: string }>(
      "providers",
      (p) => normalizeIndianPhone(p.phone ?? "") === phone,
    );
    const provider = found[0];
    if (!provider) {
      return NextResponse.json(
        { error: "You are not Registered with Kaamdaar as Provider" },
        { status: 403 },
      );
    }
    if (provider.status === "blocked") {
      return NextResponse.json({ error: "This provider account is blocked. Contact support." }, { status: 403 });
    }
    // A verified provider with no active job comes online as soon as they log in.
    // KYC/active-job rules keep unverified or busy providers offline.
    if (provider.verified && !(provider as Provider & { activeBookingId?: string }).activeBookingId) {
      try {
        await patch<Provider>("providers", provider.id, {
          availabilityStatus: "available",
          status: "Online",
          availabilityUpdatedAt: Date.now(),
        });
        (provider as Provider & { availabilityStatus?: string; status?: string }).availabilityStatus = "available";
        (provider as Provider & { availabilityStatus?: string; status?: string }).status = "Online";
      } catch {
        // Availability update is best-effort; login still succeeds.
      }
    }
    const mobileSession = await issueMobileSession("provider", provider.id);
    if (mobileSession.response) return mobileSession.response;
    try {
      await recordAudit({ actor: provider.name || "provider", action: "login", module: "Authentication", title: "Provider login successful", description: `platform=${platform}`, severity: "success" });
    } catch (error) { console.error("[audit] provider login log could not be saved", error); }
    const response = NextResponse.json({ provider: safeOwnProvider(provider as Provider & Record<string, unknown>), ...(mobileSession.sessionToken ? { sessionToken: mobileSession.sessionToken } : {}) });
    if (body.platform === "web") {
      const token = createWebSessionToken({ phone, uid: verifiedUid, role: "provider", accountId: provider.id });
      response.cookies.set({ name: "kaamdaar_session", value: token, httpOnly: true, secure: process.env.NODE_ENV !== "development", sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
    }
    return response;
  }

  const existing = await find<User & { id: string; status?: string }>(
    "users",
    (u) => normalizeIndianPhone(u.phone ?? "") === phone,
  );
  if (existing[0]) {
    if (existing[0].status === "deleted") {
      return NextResponse.json({ error: "This account has been deleted" }, { status: 403 });
    }
    // Customers blocked under the old cancellation rule move to a 15-day
    // suspension, so they can sign in and request reactivation from the dashboard.
    const prepared = await migrateLegacyBlockedIfNeeded(existing[0] as unknown as CustomerAccount);
    if (prepared.status === "blocked") {
      return NextResponse.json({
        error: "Your Kaamdaar account is blocked. To request a review, email admin@kaamdaar.com with your full name, registered mobile number and booking details. If your appeal is approved, you will receive an email confirmation.",
        code: "CUSTOMER_ACCOUNT_BLOCKED",
        supportEmail: "admin@kaamdaar.com",
      }, { status: 403 });
    }
    // An expired temporary suspension becomes active again automatically.
    const account = await refreshAccountStatus(prepared);
    const mobileSession = await issueMobileSession("customer", account.id);
    if (mobileSession.response) return mobileSession.response;
    try {
      await recordAudit({ actor: "customer", action: "login", module: "Authentication", title: "Customer login successful", description: `platform=${platform}${account.status === "suspended" ? "; suspended" : ""}`, severity: "success" });
    } catch (error) { console.error("[audit] customer login log could not be saved", error); }
    const response = NextResponse.json({ user: safeUser(account as User & Record<string, unknown>), isNew: false, ...(account.status === "suspended" ? { suspended: true } : {}), ...(mobileSession.sessionToken ? { sessionToken: mobileSession.sessionToken } : {}) });
    if (body.platform === "web") {
      const token = createWebSessionToken({ phone, uid: verifiedUid, role: "customer", accountId: account.id });
      response.cookies.set({ name: "kaamdaar_session", value: token, httpOnly: true, secure: process.env.NODE_ENV !== "development", sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
    }
    return response;
  }

  const user = await insert<User & Record<string, unknown>>("users", {
    id: phone,
    phone,
    firstName: "",
    lastName: "",
    email: "",
    createdAt: Date.now(),
    referralCode: referralCode(phone),
    role: "customer",
    status: "active",
    registrationPlatform: platform,
  });
  const mobileSession = await issueMobileSession("customer", user.id);
  if (mobileSession.response) return mobileSession.response;
  if (body.referralCode) {
    try {
      await applyReferralForNewUser(user, body.referralCode);
    } catch (error) {
      console.error("[referral] signup referral could not be applied", error);
    }
  }
  await createUserRegisteredNotification(user);
  try {
    await recordAudit({ actor: "customer", action: "login", module: "Authentication", title: "New customer verified phone login", description: `platform=${platform}`, severity: "success" });
  } catch (error) { console.error("[audit] customer login log could not be saved", error); }
  const response = NextResponse.json({ user: safeUser(user), isNew: true, ...(mobileSession.sessionToken ? { sessionToken: mobileSession.sessionToken } : {}) });
  if (body.platform === "web") {
    const token = createWebSessionToken({ phone, uid: verifiedUid, role: "customer", accountId: user.id });
    response.cookies.set({ name: "kaamdaar_session", value: token, httpOnly: true, secure: process.env.NODE_ENV !== "development", sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
  }
  return response;
}
