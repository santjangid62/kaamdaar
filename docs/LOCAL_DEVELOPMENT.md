# Kaamdaar Local Development & Build Guide

This guide is for local development without buying or upgrading a Vercel plan. It does not change production hosting, production environment variables, or production data.

## 1. Repository layout

- Web + API (Next.js): repository root
- Customer Android app (Flutter): `apps/customer_app`
- Provider Android app (Flutter): `apps/provider_app`
- Local storage: by default the Web/API uses the ignored `.data/db.json` file.
- Optional MongoDB: use a dedicated local-development database only; never point local experiments at production.

## 2. Required tools

Install these on macOS or Windows:

- Git
- Node.js 24.x (npm is included)
- Flutter stable SDK compatible with Dart 3.13.7 or newer
- Android Studio, Android SDK and Android platform tools
- JDK 17 (Android Gradle builds use Java 17)
- VS Code (recommended) with Flutter, Dart and ESLint extensions

Verify:

```bash
git --version
node --version
npm --version
flutter --version
dart --version
java -version
adb version
```

If Android Studio asks, install Android SDK Platform, Android SDK Build-Tools, Android SDK Command-line Tools and Android Emulator. Then run:

```bash
flutter doctor
flutter doctor --android-licenses
```

Resolve Android toolchain errors shown by `flutter doctor` before building.

## 3. Clone and install Web/API

```bash
git clone https://github.com/santjangid62/kaamdaar.git
cd kaamdaar
git checkout main
git pull
npm ci
```

Use Node 24 for this repository. `npm ci` installs the exact versions from package-lock.json.

## 4. Configure local environment safely

Copy the example file:

macOS/Linux:
```bash
cp .env.example .env.local
```

Windows PowerShell:
```powershell
Copy-Item .env.example .env.local
```

Edit `.env.local`. For a UI/API smoke test, Firebase web values can remain empty, but phone login will not work until valid Firebase configuration and a valid Firebase ID token are available. The current API auth route does not accept a made-up local OTP as a substitute for Firebase verification.

For database-backed local testing, set:
- Leave `MONGODB_URI` blank to use the local JSON file store (`.data/db.json`). This is the simplest and safest first run.
- If you specifically want MongoDB locally, set `MONGODB_URI` to a dedicated development database and `MONGODB_DB=kaamdaar_local`. Never use the production URI.
- `DEVICE_SESSION_SECRET` to a random secret of at least 32 characters.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` to local-only credentials.

Keep all production secrets out of this file. Do not copy production credentials into local development. Never use the production database for experiments.

Firebase Web Phone Auth requires the six `NEXT_PUBLIC_FIREBASE_*` values from a registered Firebase Web App, with Phone provider enabled. For Android, each app's Firebase Android registration must match its application ID and its own `google-services.json` must be placed at:
- `apps/customer_app/android/app/google-services.json`
- `apps/provider_app/android/app/google-services.json`

Do not commit service-account JSON or private credentials. For server-side FCM testing, use a dedicated development Firebase service account and set `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_JSON` locally only if you need push notifications.

## 5. Start Web + API locally

From the repository root:

```bash
npm run dev
```

Open:
- Web: http://localhost:3000
- Health check: http://localhost:3000/api/health

The health endpoint reports readiness checks; a healthy page response alone does not prove Firebase OTP, FCM or database writes are configured. Review the terminal output for server errors.

Other checks:

```bash
npm run lint
npm run build
npm run start
```

Run `npm run start` only after a successful `npm run build`. Stop the dev server with Ctrl+C.

## 6. Run Customer App on Android

Keep the Web/API dev server running in Terminal 1. In Terminal 2:

```bash
cd apps/customer_app
flutter pub get
flutter analyze
flutter devices
```

Android emulator:
```bash
flutter run --dart-define=API_BASE=http://10.0.2.2:3000
```

A physical Android phone must be on the same Wi-Fi as the development computer. Find the computer's LAN IPv4 address (for example `192.168.1.10`) and run:

```bash
flutter run --dart-define=API_BASE=http://192.168.1.10:3000
```

Replace the sample address with the actual computer IP. Allow Node/port 3000 through the computer firewall on the private network. Do not use `localhost` from a physical phone: it points to the phone itself.

## 7. Run Provider App on Android

In a separate Terminal:

```bash
cd apps/provider_app
flutter pub get
flutter analyze
flutter devices
```

Android emulator:
```bash
flutter run --dart-define=API_BASE=http://10.0.2.2:3000
```

Physical phone (same Wi-Fi):
```bash
flutter run --dart-define=API_BASE=http://YOUR_COMPUTER_LAN_IP:3000
```

The Provider app needs Firebase Android configuration for FCM/push notification testing. App startup is designed to continue if optional Firebase startup fails, but push notifications will not work until Firebase is correctly configured.

## 8. Build debug APKs locally

Customer:
```bash
cd apps/customer_app
flutter clean
flutter pub get
flutter build apk --debug --dart-define=API_BASE=http://10.0.2.2:3000
```

Provider:
```bash
cd apps/provider_app
flutter clean
flutter pub get
flutter build apk --debug --dart-define=API_BASE=http://10.0.2.2:3000
```

For installation on a physical phone, build with your computer LAN IP instead of `10.0.2.2`. If the phone will use a hosted backend later, build with that HTTPS API base URL.

APK output:
- Customer: `apps/customer_app/build/app/outputs/flutter-apk/app-debug.apk`
- Provider: `apps/provider_app/build/app/outputs/flutter-apk/app-debug.apk`

Install over USB with USB debugging enabled:
```bash
adb devices
adb install -r apps/customer_app/build/app/outputs/flutter-apk/app-debug.apk
adb install -r apps/provider_app/build/app/outputs/flutter-apk/app-debug.apk
```

Debug APKs are for development/testing. They are not signed for Play Store distribution. Release builds require a private release keystore and secure signing configuration; do not publish a debug-signed APK.

## 9. Local testing order

1. Start local Next.js API and verify `/api/health`.
2. Confirm local development database is selected; inspect `MONGODB_DB` before testing any write.
3. Verify Firebase Phone Auth using Firebase's authorized test phone numbers, or a controlled development Firebase project.
4. Run Customer App and test login, profile/address and booking only with test accounts and test data.
5. Run Provider App with a development provider account and verify offer/accept/reject flow.
6. Test push notifications only after Firebase FCM credentials and Android app registrations are correct.
7. Test scheduled booking/cron separately. Vercel Cron does not run automatically on localhost. For local testing, invoke the cron route manually with the local `CRON_SECRET` authorization header only after reviewing the route and using the local database.
8. Do not run booking, payment, cancellation or migration tests against production data.

## 10. Common problems

- `Failed to connect` from Android: use `10.0.2.2` for emulator or the computer's LAN IP for a physical phone; ensure port 3000 is reachable.
- `Payment required / DEPLOYMENT_DISABLED`: an old app build may still point to the disabled Vercel API. Rebuild with the local `API_BASE` command above.
- Firebase app not configured: verify the two Android `google-services.json` files and Firebase application IDs.
- Firebase OTP rejected: verify Phone provider is enabled, the number is in E.164 format (+91...), and test numbers/codes are configured in the same Firebase project.
- MongoDB connection error: check the local DB URI, Atlas IP allowlist/network access and database user permissions. Do not widen production access just to make local tests pass.
- Gradle/Maven 429: retry after a short wait; do not change dependency versions just to bypass a temporary repository rate limit.

## 11. What local mode does not provide

- A public internet URL for customers/providers.
- Background execution after your computer is shut down.
- Vercel's scheduled cron service.
- Public FCM/OTP service unless Firebase is configured.
- A production release signature.

For a team demo over the same Wi-Fi, use the computer's LAN IP. For remote testers, deploy to an accessible free host later and update the API base URL. Keep production database and credentials separate throughout.
