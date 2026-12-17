import { getFirebaseAuth, isFirebaseConfigured } from "./firebase";
import { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from "firebase/auth";
import type { User } from "./types";

/**
 * Dev-only local login. When `NEXT_PUBLIC_DEV_PHONE_AUTH=true`, the OTP is the
 * fixed `DEV_PHONE_AUTH_OTP` code and the server's `/api/auth` `dev_verify`
 * action issues the session. The server refuses that action unless it is
 * enabled there and the request arrives on a loopback host.
 */
export const isDevPhoneAuth = process.env.NEXT_PUBLIC_DEV_PHONE_AUTH === "true";

let confirmation: ConfirmationResult | null = null;
let recaptcha: RecaptchaVerifier | null = null;

let devOtpRequest: Promise<string | null> | null = null;

/**
 * The dev OTP the local server compares against (`DEV_PHONE_AUTH_OTP`).
 * Asked from the server so the hint cannot drift from the checked value, and
 * so a deployed site answers `null` even if the public flag is set there.
 */
export function getDevOtp(): Promise<string | null> {
  if (!isDevPhoneAuth) return Promise.resolve(null);
  if (!devOtpRequest) {
    devOtpRequest = fetch("/api/auth/dev-mode", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        const data = (await response.json().catch(() => ({}))) as { enabled?: boolean; otp?: string };
        return data.enabled && data.otp ? data.otp : null;
      })
      .catch(() => null);
  }
  return devOtpRequest;
}

async function authRequest(body: Record<string, unknown>) {
  const response = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Phone verification failed");
  return data;
}

export async function sendOtp(phone: string): Promise<string> {
  if (isDevPhoneAuth) return "";
  const data = await authRequest({ action: "send_otp", phone, platform: "web" });
  return String(data.otp ?? "");
}

/** Completes Firebase OTP and asks the server to resolve the verified account. */
export async function verifyOtp(
  phone: string,
  code: string,
): Promise<{ user: User; isNew: boolean }> {
  if (isDevPhoneAuth) {
    return authRequest({ action: "dev_verify", phone, otp: code, platform: "web" }) as Promise<{ user: User; isNew: boolean }>;
  }
  return authRequest({
    action: "verify_otp",
    phone,
    otp: code,
    platform: "web",
  });
}

export function resetOtpFlow() {
  if (isDevPhoneAuth) return;
  confirmation = null;
  recaptcha?.clear();
  recaptcha = null;
}

/** Pair a customer browser with the one authorized native device. */
export async function pairBrowser(code: string): Promise<{ role: "customer" | "provider"; user?: User }> {
  const response = await fetch("/api/auth/pair", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ code: code.replace(/\\D/g, "").slice(0, 6) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Browser pairing failed");
  if (data.role !== "customer" && data.role !== "provider") throw new Error("Paired account role is invalid");
  if (data.role === "provider") return { role: "provider" };
  const userResponse = await fetch(`/api/users/resolve?phone=${encodeURIComponent(String(data.phone ?? ""))}`, {
    cache: "no-store", credentials: "same-origin",
  });
  const userData = await userResponse.json().catch(() => ({}));
  if (!userResponse.ok || !userData.user) throw new Error(userData.error ?? "Customer profile could not be loaded");
  return { role: "customer", user: userData.user as User };
}


/** Verify Provider web OTP and request a secure provider web session. */
export async function verifyProviderOtp(phone: string, code: string): Promise<{ provider: import("./types").Provider }> {
  if (isDevPhoneAuth) {
    return authRequest({ action: "dev_verify", phone, otp: code, role: "provider", platform: "web" }) as Promise<{ provider: import("./types").Provider }>;
  }
  return authRequest({ action: "verify_otp", phone, otp: code, role: "provider", platform: "web" }) as Promise<{ provider: import("./types").Provider }>;
}
