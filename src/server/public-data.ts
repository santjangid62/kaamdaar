/** Redaction helpers for data returned to customers, providers and the public. */
import type { Provider, User } from "../lib/types";

const PUBLIC_PROVIDER_FIELDS = [
  "id", "name", "services", "tier", "lat", "lng", "city", "h3Cell",
  "rating", "jobs", "experience", "verified", "policeVerified", "hourlyRate",
  "reviewCount", "activeBookingId", "availabilityStatus", "availabilityUpdatedAt",
  "status", "profilePhoto", "upiQrCode", "upiId",
] as const;

/** Public roster shape: no phone, push tokens, live GPS or private review rows. */
export function publicProvider(
  provider: Provider & Record<string, unknown>,
  options: { includeReviews?: boolean } = {},
): Provider {
  const allowed = new Set<string>(PUBLIC_PROVIDER_FIELDS);
  if (options.includeReviews) allowed.add("reviews");
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (provider[key] !== undefined) out[key] = provider[key];
  }
  return out as unknown as Provider;
}

/** Customer shape safe to send back to its owner or the client. */
export function safeUser(user: User & Record<string, unknown>): User {
  const safe = { ...user } as Record<string, unknown>;
  delete safe.fcmTokens;
  delete safe.fcmPlatform;
  delete safe.currentLocation;
  delete safe.locationUpdatedAt;
  delete safe.passwordHash;
  return safe as unknown as User;
}

/** Provider's own record: keep profile data, strip device push tokens. */
export function safeOwnProvider(provider: Provider & Record<string, unknown>): Provider {
  const safe = { ...provider } as Record<string, unknown>;
  delete safe.fcmTokens;
  delete safe.fcmPlatform;
  delete safe.passwordHash;
  return safe as unknown as Provider;
}
