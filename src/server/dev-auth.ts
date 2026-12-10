/**
 * Dev-only phone login helpers.
 *
 * The dev OTP login exists so local web dashboards can be opened without
 * Firebase SMS or console test numbers. It must be impossible to turn on for a
 * deployed site, so every dev path needs BOTH:
 *  - `DEV_PHONE_AUTH_ENABLED=true` on this server, and
 *  - a loopback request host (localhost, 127.0.0.1 or ::1).
 * A deployed site is reached through its public domain, never through a
 * loopback host, so the switch stays off there even if the flag is set.
 */

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** One host value without its port, lower-cased. "" when it is unusable. */
function hostname(value: string | null): string {
  // Proxies may send a comma-separated list; the first entry is the client.
  const raw = (value ?? "").split(",")[0].trim();
  if (!raw) return "";
  // IPv6 literals keep their brackets in the Host header: [::1]:3000
  if (raw.startsWith("[")) return raw.slice(0, raw.indexOf("]") + 1).toLowerCase();
  return raw.split(":")[0].toLowerCase();
}

/**
 * True only when every host signal of the request is a loopback name.
 * `Host` alone is not trusted: a proxy or tunnel also reports itself in
 * `X-Forwarded-Host`, and that value names the public domain a deployed site
 * is served on. A public name in either place makes the request non-local.
 */
export function isLoopbackRequest(req: Request): boolean {
  const names = [hostname(req.headers.get("host")), hostname(req.headers.get("x-forwarded-host"))]
    .filter(Boolean);
  if (!names.length) return false;
  return names.every((name) => LOOPBACK_HOSTS.has(name));
}

/** Full check for the dev OTP login: server flag on AND a loopback request. */
export function isDevPhoneLoginAllowed(req: Request): boolean {
  return process.env.DEV_PHONE_AUTH_ENABLED === "true" && isLoopbackRequest(req);
}

/**
 * The dev OTP this server accepts: `DEV_PHONE_AUTH_OTP`, but only when it is a
 * real 6-digit code. There is no default code, so a forgotten or malformed
 * value switches the dev login off instead of accepting a guessable number.
 */
export function devOtpCode(): string | null {
  const code = (process.env.DEV_PHONE_AUTH_OTP ?? "").trim();
  return /^\d{6}$/.test(code) ? code : null;
}

/**
 * The single decision the `dev_verify` route makes: `null` means the request
 * may continue, otherwise the status and message to answer with.
 */
export function devPhoneLoginError(req: Request): { status: number; error: string } | null {
  if (!isDevPhoneLoginAllowed(req)) {
    return { status: 403, error: "Dev phone login is disabled on this server" };
  }
  if (!devOtpCode()) {
    return { status: 503, error: "Dev phone login has no valid 6-digit DEV_PHONE_AUTH_OTP" };
  }
  return null;
}
