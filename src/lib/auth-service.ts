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

export async function sendOtp(phone: string): Promise<void> {
  if (isDevPhoneAuth) return;
  if (!isFirebaseConfigured) {
    throw new Error("Firebase Phone Auth is not configured. Add the Firebase web app credentials first.");
  }
  const auth = getFirebaseAuth();
  if (!recaptcha) recaptcha = new RecaptchaVerifier(auth, "kaamdaar-recaptcha", { size: "invisible" });
  try {
    confirmation = await signInWithPhoneNumber(auth, phone, recaptcha);
  } catch (error) {
    confirmation = null;
    try { recaptcha.clear(); } catch { /* verifier may already be cleared */ }
    recaptcha = null;
    const code = error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "unknown")
      : "unknown";

    if (code === "auth/billing-not-enabled") {
      throw new Error(
        "Firebase is blocking SMS OTP because Cloud Billing is not linked to this project. " +
        "For real mobile numbers, the project owner must link a Cloud Billing account. " +
        "For no-SMS testing, add a fictional number (not an existing subscriber number) " +
        "under Firebase Console > Authentication > Phone numbers for testing, using its exact +91 format and test code. " +
        "This is a Firebase project setting, not an app-code error.",
      );
    }
    if (code === "auth/unauthorized-domain") {
      throw new Error(
        "This website domain is not authorized in Firebase Authentication. " +
        "Add the current Kaamdaar domain under Firebase Console > Authentication > Settings > Authorized domains.",
      );
    }
    throw new Error(`Firebase OTP request failed (${code})`);
  }
}

/** Completes Firebase OTP and asks the server to resolve the verified account. */
export async function verifyOtp(
  phone: string,
  code: string,
): Promise<{ user: User; isNew: boolean }> {
  if (isDevPhoneAuth) {
    return authRequest({ action: "dev_verify", phone, otp: code, platform: "web" }) as Promise<{ user: User; isNew: boolean }>;
  }
  if (!isFirebaseConfigured || !confirmation) {
    throw new Error("OTP session expired. Request a new code.");
  }
  const credential = await confirmation.confirm(code);
  confirmation = null;
  const idToken = await credential.user.getIdToken(true);
  return authRequest({
    action: "verify",
    phone,
    idToken,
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
  if (!isFirebaseConfigured || !confirmation) throw new Error("OTP session expired. Request a new code.");
  const credential = await confirmation.confirm(code);
  confirmation = null;
  const idToken = await credential.user.getIdToken(true);
  return authRequest({ action: "verify", phone, idToken, role: "provider", platform: "web" }) as Promise<{ provider: import("./types").Provider }>;
}
