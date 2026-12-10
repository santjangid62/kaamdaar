# Kaamdaar

## Production integrations

- **MongoDB Atlas** is the authoritative application database. Set `MONGODB_URI` and `MONGODB_DB=kaamdaar` in Netlify's Production environment for the live site. Production refuses to fall back to the ephemeral `/tmp` JSON store.
- **Firebase Phone Authentication** verifies customer/provider phone OTP. Configure all six `NEXT_PUBLIC_FIREBASE_*` Web App values from the Firebase project and enable Phone as a sign-in provider in Firebase Authentication. Add the deployed website domains to Firebase Authentication → Settings → Authorized domains.
- **Firebase Cloud Messaging (FCM)** sends provider job-offer push notifications. Set `FIREBASE_PROJECT_ID` and the complete service-account JSON in `FIREBASE_SERVICE_ACCOUNT_JSON` as encrypted Netlify environment variables. The Netlify Scheduled Function calls the scheduled-booking dispatch endpoint every minute. It derives a purpose-specific bearer token from `DEVICE_SESSION_SECRET`; optionally set a separate `CRON_SECRET` override (32+ characters). Never commit service-account JSON to Git.
- **Admin login** requires `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_SESSION_SECRET` in Netlify Production.
- **Super Admin login** should use its own `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, and `SUPER_ADMIN_SESSION_SECRET` (32+ characters); the server supports fallback to the Admin password/session secret only when the dedicated Super Admin values are omitted. Keep both roles on strong, separate credentials for public launch.

## Unified production backend

The production web application is served from `https://kaamdaar.netlify.app`. Admin, Super Admin, Customer Web and Provider Web call the same Next.js API and use the same MongoDB database selected by `MONGODB_DB=kaamdaar`. Both Flutter apps use that same API by default; CI APKs explicitly build with `API_BASE=https://kaamdaar.netlify.app`. Do not point a production app build at a preview, QA, or legacy Freebuff endpoint.

## QA phone sign-in and APKs

- CI builds separate **Customer** and **Provider** Android QA debug APKs and uploads each as a downloadable GitHub Actions artifact.
- QA APKs are built with `FIREBASE_PHONE_AUTH_TESTING=true`. This disables Android app-verification only in debug builds; release builds keep normal Firebase app verification enabled.
- In Firebase Console → Authentication → Sign-in method → Phone numbers for testing, add the two authorized QA phone numbers and assign the same fixed 6-digit test code `123456` to each. Firebase does not send SMS for configured test numbers. Use the configured code on both web and the two QA APKs.
- Do not add real customer numbers as test numbers outside a controlled QA environment. Remove the test-number entries before public launch if they are no longer needed.

## Full local development and Android builds

For the complete macOS/Windows setup, environment configuration, emulator/physical-device API URLs, Customer/Provider run commands, APK build commands, installation and troubleshooting, see [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md).

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Fill the Firebase Web App values and MongoDB Atlas connection string.
3. Set Admin and Super Admin credentials plus `DEVICE_SESSION_SECRET` and `CRON_SECRET` in Netlify Production. Keep `.env.local` out of Git.
4. Install dependencies with `npm ci`, then run `npm run dev`.
5. Check `GET /api/health` for a non-secret readiness report.

## Advanced booking engine rollout

- Provider H3 cells use resolution 8 and are derived from the provider's authoritative latitude/longitude.
- Instant booking candidate discovery uses MongoDB H3 cell lookup with K=1, expanding to K=2 when fewer than three service-matching candidates are found; the final candidate set is still checked against the exact 5 km Haversine policy.
- New provider registrations and provider GPS updates write the derived H3 cell. Existing providers can be migrated with a dry-run first:

  `npm run db:backfill-provider-h3`

  After reviewing the report and confirming the intended database and backup, run:

  `npm run db:backfill-provider-h3 -- --apply`

  The script only adds/updates `h3Cell` and `h3Resolution`, processes bounded batches, and creates the sparse cell index. Once every eligible provider has been backfilled and verified, set `H3_LEGACY_FALLBACK=false` in that environment to enable indexed-only reads.
- Set `OSRM_BASE_URL` to a trusted OSRM server to use road ETA when a provider accepts. If unavailable or timed out, the API retains its existing estimate fallback.
- Do not activate service-area polygons until approved Jaipur GeoJSON coverage boundaries are supplied.

## Booking-engine operational settings

- `OSRM_BASE_URL` enables the OSRM Route ETA on acceptance and the OSRM Table matrix during instant/scheduled candidate ranking. Requests have bounded timeouts; missing or failed routing falls back to the existing distance estimate.
- `SERVICE_AREA_POLYGONS_ENABLED=false` is the safe default. Admin can manage approved GeoJSON Polygon zones through `GET/POST/PATCH /api/admin/service-areas`. Upload and validate official Jaipur coverage polygons before enabling it; with the flag enabled, both booking creation and nearby-provider visibility enforce the polygons.
- Instant and scheduled ranking use the handbook's illustrative ETA/distance/quality/availability weights. Review actual booking outcomes before tuning them.
- `GET /api/admin/dispatch-analytics` provides a privacy-safe 24-hour dispatch funnel, H3 demand/supply snapshot and ETA error metrics for Admin.
- Demand multipliers, temporal batching, Hungarian matching and DeepETA training remain gated until Operations/Product approval and sufficient measured data exist.

## Production readiness

`GET /api/health` performs a read-only MongoDB ping and reports the selected database name plus readiness of Firebase Phone Auth, FCM, Admin, Super Admin, device sessions, and scheduled-booking dispatch. It never returns credential values. The scheduled-bookings Netlify Function runs every minute on published production deploys and requires `CRON_SECRET` to match the API endpoint.

## Commands

```bash
npm ci
npm run lint
npm run test:geo
npm run build
npm run dev
```
