# Kaamdaar — Client Handover Guide

Everything a new client needs: what each part does, where it lives, and how to go live.

## 1. What the client gets

| Part | Where | Purpose |
| --- | --- | --- |
| Customer website | `/` (brand domain) | Browse services, see prices, book, track, pay |
| Customer Android app | `apps/customer_app` | Same booking flow on the phone |
| Provider Android app | `apps/provider_app` | Professionals accept jobs, wallet, payouts, KYC |
| Admin panel (web) | `/admin` | Bookings, providers, customers, catalogue, payments, reports |
| Super Admin panel (web) | `/super-admin` | Owner-level settings, admins, audit |
| Admin Android app | `apps/admin_app` | Live dashboard, charts and back-office on the phone |
| Backend API + database | `src/app/api`, `src/server`, MongoDB Atlas | One shared API for website and all apps |
| AI assistant (Kaamdaar Bot) | Every website page | Chat + voice booking help in Hindi and English |

## 2. Folder map

- `src/app` — pages and API routes
- `src/components` — website UI
- `src/lib` — i18n, pricing, SEO, icons, vector images
- `src/server` — database, dispatch, payments, stats
- `apps/` — three Flutter Android apps
- `public/vector` — SVG illustrations used on the website
- `scripts/client-setup` — one-click client setup script
- `tests` — automated Node tests
- `docs` — all guides

## 3. First-time setup for a client

1. Double-click `scripts/client-setup/setup-client.cmd`.
2. Fill: brand domain, MongoDB Atlas connection string, Admin email/password, Super Admin email/password, Firebase keys.
3. Script writes `.env.local` and generates strong secrets.
4. Run `npm ci`, then `npm run dev` to test, then `npm run build`.
5. Add the same values in Netlify → Site settings → Environment variables, then deploy.
6. Point the client domain to Netlify and add it to Firebase → Authentication → Authorized domains.

## 4. Mobile apps

- Build with the client API URL: `flutter build apk --release --dart-define=API_BASE=https://<client-domain>`.
- Customer app: `apps/customer_app`. Provider app: `apps/provider_app`. Admin app: `apps/admin_app`.
- GitHub Actions workflow `.github/workflows/android-apks.yml` builds APKs automatically.

## 5. Daily operations (Admin panel)

- **Bookings**: all bookings, live bookings, cancelled, missed.
- **Providers**: KYC queue, verification, payouts, ID cards.
- **Catalogue**: categories, services, prices, premium prices, imports.
- **Finance**: payments, invoices, commission, GST, coupons.
- **Content**: banners, FAQs, pages.
- **Settings**: admin users, roles, service areas, system settings.

## 6. Client handover checklist

- [ ] Brand domain live with HTTPS
- [ ] MongoDB Atlas database ready and backed up
- [ ] Admin and Super Admin logins created with strong passwords
- [ ] Firebase Phone Auth and FCM configured
- [ ] APKs built with the production API URL and installed
- [ ] Home page vector images, prices and categories checked
- [ ] SEO: sitemap, robots, structured data live
- [ ] Client training: admin panel + bot + booking flow
