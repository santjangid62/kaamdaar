# Kaamdaar — Har Kaam Turant

Home-services booking platform: customer website, customer/provider/admin Android apps and one shared Next.js API + MongoDB backend.

## Project map

| Folder | What is inside |
| --- | --- |
| `src/app` | Next.js pages (website + `/admin`, `/super-admin`, `/provider`, `/dashboard`) and `/api` routes |
| `src/components` | Website UI components (home, services, booking, bot, admin screens) |
| `src/lib` | Shared front-end logic: i18n, pricing, SEO, vector image map, admin auth |
| `src/server` | Backend logic: database, catalogue, dispatch, payments, stats, push |
| `src/app/api` | HTTP endpoints used by the website and all three mobile apps |
| `apps/customer_app` | Customer Android app (Flutter) |
| `apps/provider_app` | Provider (professional) Android app (Flutter) |
| `apps/admin_app` | Admin back-office Android app (Flutter) |
| `public` | Static images: `vector/` SVG illustrations, logos, icons, manifest |
| `scripts` | Dev server, seeding, migrations, `client-setup` (one-click client setup), APK server |
| `tests` | Node test files (`npm test`) |
| `docs` | Setup, database design, screen map, handover guide, client notes |
| `content` | Bot training knowledge base |
| `netlify` | Netlify scheduled function |
| `.github/workflows` | CI: web build, tests, Android APK builds |

## Client setup (one click)

Run `scripts/client-setup/setup-client.cmd` (double-click on Windows) to write `.env.local` for a new client, including brand domain and strong random secrets. See `scripts/client-setup/README.md` and `docs/CLIENT_HANDOVER_GUIDE.md`.

## SEO and AI answer engines

- Metadata, canonical URLs and Open Graph are set in `src/app/layout.tsx` and `src/lib/seo.ts`.
- `src/app/sitemap.ts` builds the sitemap (static pages + live services), `src/app/robots.ts` sets crawler rules.
- JSON-LD structured data: Organization + WebSite (site-wide), FAQPage (home and services), Service + BreadcrumbList (service detail pages).
- `public/llms.txt` lists key pages and FAQs for AI answer engines.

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

### Dev OTP login (local only)

The web login pages accept a fixed OTP on your own machine, so you do not need Firebase SMS. Turn it on with these three values in `.env.local`:

```dotenv
NEXT_PUBLIC_DEV_PHONE_AUTH=true
DEV_PHONE_AUTH_ENABLED=true
DEV_PHONE_AUTH_OTP=123456
```

- `DEV_PHONE_AUTH_OTP` must be exactly 6 digits. If it is missing or wrong, the dev login answers 503.
- The server also checks the request host. Only `localhost`, `127.0.0.1` and `::1` are allowed; any public `Host` or `X-Forwarded-Host` gets 403. A deployed site cannot use the dev login, even if the flags reach its environment.
- Restart `npm run dev` after you change `.env.local`.

## Production readiness

`GET /api/health` performs a read-only MongoDB ping and reports the selected database name plus readiness of Firebase Phone Auth, FCM, Admin, Super Admin, device sessions, and scheduled-booking dispatch. It never returns credential values. The scheduled-bookings Netlify Function runs every minute on published production deploys and requires `CRON_SECRET` to match the API endpoint.

## Commands

```bash
npm ci
npm run lint
npm run build
npm run dev
```

## Tests

```bash
npm test           # every node:test file: 18 tests
npm run build      # production build
npx tsc --noEmit   # TypeScript check
```

`npm test` runs bare `node --test`, so it finds every `*.test.mjs` file in the repo:
5 dev login guard tests in `dev-login-guard.test.mjs` and 13 PostHog analytics tests
in `posthog-analytics.test.mjs`. CI runs `npm test` on every push and pull request to `main`.
