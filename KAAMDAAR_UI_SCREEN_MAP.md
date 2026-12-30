# Kaamdaar — Complete UI Screen Map & Figma Handoff

> Purpose: one reference for every screen in the project — where it comes from, which file renders it, what sections it has, which actions/data it uses, and what states need a Figma design. Use this document to build the Figma file, then share the Figma file back to update the UI.

**Last updated:** December 2026

---

## 1. Project Overview

Kaamdaar is a hyperlocal home-services platform. One Next.js backend serves five products:

| Product | Folder | Entry point | Notes |
|---|---|---|---|
| Customer website | `src/app` (public routes) | `src/app/page.tsx` → `src/components/HomeView.tsx` | Public pages + logged-in `/dashboard` + booking/tracking |
| Provider website | `src/app/provider/page.tsx` | `ProviderPortalPage` in same file | Provider desktop portal (offers, jobs, wallet, KYC) |
| Admin panel | `src/app/admin/**` | `/admin/login` → `/admin` | Sidebar panels + special pages |
| Super Admin | `src/app/super-admin/**` | `/super-admin/login` → `/super-admin` | Platform owner console |
| Customer Android app | `apps/customer_app` | `lib/main.dart` → `SplashScreen` | Flutter, navy + flame orange branding |
| Provider Android app | `apps/provider_app` | `lib/main.dart` → `SplashScreen` | Flutter, green partner branding |

Backend API: `src/app/api/**` (Next.js route handlers). Data: MongoDB Atlas collections (`users`, `providers`, `bookings`, `services`, `categories`, `subcategories`, `addresses`, `complaints`, `reviews`, `notifications`, `wallets`, `walletTxns`, `walletTopups`, `providerPayments`, `coupons`, `ads`, `adminUsers`, `auditLogs`, `serviceAreas`, …).

**Local dev ports:** Next.js `127.0.0.1:54138`, LAN proxy `0.0.0.0:54137` (`scripts/dev.mjs`). APKs are served from `public/downloads/`.

**Languages:** English, Hinglish (default mix), Hindi (`hi`). App language selector stores `kaamdaar.app.language`; UI strings use `KaamdaarLanguage.text(en, hinglish[, hi])`.

---

## 2. Design Tokens

### 2.1 Website / Admin colors (`src/app/globals.css`)

| Token | Value | Use |
|---|---|---|
| Navy | `#001C3C` | Navbar, headings, brand |
| Navy 700 | `#00172C` | Deep surfaces |
| Primary (Blue) | `#0050BB` | Buttons, links, active states |
| Primary dark | `#0043AD` | Hover |
| Primary light | `#E8F1FB` / `#EDF7FF` | Soft backgrounds, active sidebar items |
| Flame / Gold | `#FFCD38` | Primary CTA, highlights, badges |
| Flame 600 | `#EDB222` | Hover / accent text |
| Orange | `#FF7D00` | Highlights, amber accents |
| Off-white | `#F5FAFF` | Page background |
| Surface | `#FFFFFF` | Cards |
| Sky | `#EDF7FF` | Soft sections |
| Light blue | `#DCEAF7` | Borders/illustrations |
| Soft orange | `#FFF1E6` | Warm callouts |
| Border | `#C9D9EC` | Card borders |
| Slate | `#5A687B` | Body text |
| Slate 900 | `#071B30` | Strong text |
| Green | `#03A878` | Success, verified |
| Red | `#DC4545` | Errors, cancelled |
| Slate text | `#334155`, `#1E293B` | Admin/site body text |

**Fonts:** `Noto Sans` (sans/heading), `Noto Devanagari` (Hindi), `JetBrains Mono` (codes/OTP). Utility classes: `.card`, `.btn-primary`, Tailwind-style rounded cards (`rounded-2xl`, `rounded-3xl`), shadows `shadow-sm`/`shadow-lg`, layout max-width ~`max-w-6xl/7xl`.

**Responsive:** Website designed mobile-first; hero `sm:text-5xl lg:text-6xl`; admin is desktop-first with collapsible sidebar; Super Admin desktop.

### 2.2 Customer App colors (`apps/customer_app/lib/core/theme.dart`)

| Token | Light | Dark |
|---|---|---|
| `bg` | `#F5FAFF` | `#0B1220` |
| `card` | `#FFFFFF` | `#111C2E` |
| `cardAlt` | `#EDF7FF` | `#16263D` |
| `border` | `#C9D9EC` | `#24364F` |
| `text` | `#071B30` | `#E6EEF8` |
| `muted` | `#5A687B` | `#9FB0C4` |
| `textDim` | `#94A3B8` | `#6B7C92` |
| `navy` | `#001C3C` | — |
| `navySoft` | `#0043AD` | — |
| `flame` | `#FF7D00` | — |
| `flameDark` | `#E89A00` | — |
| `amber` | `#FFCD38` | — |
| `green` | `#03A878` | — |
| `red` | `#DC4545` | — |
| `blue` | `#0050BB` | — |

**Shape & spacing:** cards `CardBox` radius 16, border 1px `border`, soft shadow; bottom sheets radius 26 top; primary buttons height 54 radius 14–15; input radius 12–15; chips/pills radius 999; bottom nav floating glass bar radius 34–42 with 5 slots; horizontal padding 16–22; vertical section gap 14–18.

**Shared widgets:** `PrimaryBtn` (orange 54px CTA, optional icon, busy spinner), `GhostBtn` (outlined), `CardBox` (tap ripple supported), `StatusChip` (status pill), `ProviderCountLabel` (dot + "N providers online" text only), `_CatalogCountBadge` (dot + colored text only, no pill background).

**Logo asset:** `assets/kaamdaar-logo-white.png` (white logo used on navy/orange gradients).

### 2.3 Provider App colors (`apps/provider_app/lib/core/theme.dart`)

| Token | Value |
|---|---|
| `bg` | `#F2FAF5` |
| `card` | `#FFFFFF` |
| `cardAlt` | `#E6F6EE` |
| `border` | `#BFE2D1` |
| `text` | `#0B2A1E` |
| `muted` | `#557166` |
| `textDim` | `#90ADA0` |
| `green` / `flame` | `#0E9F6E` |
| `greenDark` | `#045B3A` |
| `amber` | `#FFCD38` |
| `red` | `#DC4545` |
| `blue` | `#1A7F6B` |

Provider app uses light theme only, green palette (distinct from customer orange), same `PrimaryBtn`, `GhostBtn`, `CardBox`, `StatusChip` patterns, radius 16–20, bottom nav 5 items with floating dark glass bar. Splash background `greenDark`.

---

## 3. Shared Business Rules (important for labels, badges, states)

### 3.1 Booking status flow

| Status | Label shown | Color | Meaning |
|---|---|---|---|
| `dispatched` | Finding your Pro… | Blue `#0050BB` | Searching nearby providers (map + radar + timer up to 5 min) |
| `dispatched` + `dispatchFailedAt` | No Nearby Provider Found | Red / dark red card | Search failed; shows all booking details + retry/support |
| `accepted` | Pro assigned | Flame `#FF7D00` | Provider accepted |
| `scheduled` | Scheduled | Flame | Future scheduled booking (assigned 5h before slot) |
| `enroute` | On the way | Violet `#A78BFA` | Provider travelling, live map + ETA |
| `arrived` | Arrived | Violet `#A78BFA` | Start OTP shown to customer |
| `in_progress` | Service started | Sky `#38BDF8` | Work timer running, add-ons allowed with OTP |
| `pending_confirm` | Awaiting your confirmation | Cyan `#22D3EE` | Completion OTP shown to customer |
| `completed` | Completed | Green `#03A878` | Payment + invoice + review |
| `cancelled` | Cancelled | Red `#DC4545` | Cancelled/failed |

Dispatch: one active request per provider, multiple bookings for one customer allowed, customer cannot get the same provider for concurrent live bookings. Search rings 3 km first, then 5 km.

### 3.2 Payment & billing

- **Payment method:** Cash or UPI. UPI shows provider UPI ID + dynamic amount QR (`/api/bookings/[id]/payment-qr`) + uploaded provider QR + UPI reference (UTR) input.
- **Payment statuses:** `unpaid`, `reported` (UPI ref or provider collection reported → Admin verification pending), `verified` (paid), `disputed` (under review).
- **Bill:** Base price (service + add-ons, regular/premium tier) → coupon discount → Taxable amount → CGST 2.5% + SGST 2.5% = Total GST 5% (on top of base) → Grand total payable. GST settings come from backend (`/api/coupons` includes `gst` config).
- **Provider payout:** Provider receives full amount (cash/UPI). Kaamdaar debits **10% commission on base price** from provider wallet when payment is verified.
- **Invoice PDF:** `/api/bookings/[id]/invoice` (share via system share/print).
- **Add-ons:** During `in_progress`, customer adds services from provider's own service list → pending `additionalWorkProposal` + customer OTP; bill/timer change only after provider verifies OTP (`/api/bookings/[id]/additional-work`). Provider can also send a custom extra-work quote requiring customer OTP.
- **Complaint window:** A completed booking accepts complaints only for **3 days** after completion (`completedAt`); after that the backend returns 422 and the app shows "Complaint window is closed".
- **Timer:** Server-synced clock (`serverNow` returned in booking APIs, `Api.serverNow` in apps); service timer counts from server `startedAt`; dispatch timer counts to `dispatchDeadlineAt`.

---

## 4. Navigation Maps (from where each screen opens)

### 4.1 Customer Android app

```text
main.dart → SplashScreen
SplashScreen
 ├─ session exists → ProfileSetupScreen (if firstName empty) / HomeScreen(homeTab:0)
 └─ no session
     ├─ onboarding not seen → OnboardingScreen (3 slides, Skip)
     │     └─ Skip / Get Started → LoginScreen
     └─ onboarding seen → LoginScreen
LoginScreen → OtpScreen (phone + OTP)
OtpScreen
 ├─ new user / empty name → ProfileSetupScreen (inside LanguageSelectionScreen if no language saved)
 └─ existing user → LanguageSelectionScreen (first run) → HomeScreen
ProfileSetupScreen → Save & Start Booking → HomeScreen

HomeScreen (bottom nav)
 ├─ Tab 0  Home (_HomeTab)
 │    ├─ bell icon → NotificationsScreen
 │    ├─ profile avatar → Tab 4 Profile
 │    ├─ active booking card → TrackScreen
 │    ├─ category card → _CategoryBrowseScreen → service card → bottom sheet → ServiceDetailScreen
 │    ├─ search result → _open bottom sheet → ServiceDetailScreen (or "No provider available" dialog)
 │    └─ top-rated filter pills filter catalogue
 ├─ Tab 1  BookingsScreen → booking card → TrackScreen
 ├─ Center Bot button → KaamdaarBot bot sheet (chat/voice + embedded KaamdaarMobileBookingFlow)
 ├─ Tab 3  CustomerReviewsScreen → completed booking → TrackScreen
 └─ Tab 4  ProfileScreen
      ├─ My Bookings → BookingsScreen
      ├─ Saved Addresses → AddressesScreen → Add/Edit AddressForm
      ├─ Language dialog, Pair Web Browser dialog, Help dialog
      └─ Logout → LoginScreen (clears stack)

ServiceDetailScreen
 ├─ tabs Overview / Pricing / FAQ
 └─ Book Now → BookingScreen
BookingScreen
 ├─ Confirm Booking (instant) → TrackScreen (replace)
 ├─ Confirm Booking (scheduled) → "Scheduled booking confirmed" dialog → TrackScreen
 └─ + Add New → address dialog → save → reload

TrackScreen (single tracking screen, changes by booking status)
 ├─ OTP popups (start OTP / completion OTP)
 ├─ provider cart add-on sheet (accepted/enroute/arrived/in_progress)
 ├─ UPI reference submit, complaint form, review form, invoice share
 └─ navigation to Home via Back
```

### 4.2 Provider Android app

```text
main.dart → SplashScreen
SplashScreen
 ├─ session exists → ProviderShell
 └─ no session → LoginScreen (phone → OTP in same screen)
LoginScreen → LanguageSelectionScreen (first run)
 ├─ provider profile missing → RegistrationScreen → ProviderShell
 └─ provider exists → ProviderShell

ProviderShell (bottom nav)
 ├─ Tab 0 DashboardTab
 │    ├─ incoming offer card → accept → JobDetailScreen
 │    ├─ active job card → JobDetailScreen
 │    └─ JobAlertCenter → full-screen JobAlertScreen / navigates to JobDetailScreen
 ├─ Tab 1 JobsTab (My Jobs: Ongoing / Completed chips) → JobDetailScreen
 ├─ Tab 2 MissedBookingsTab (cancelled/missed history with filters)
 ├─ Tab 3 WalletTab (Current Balance, Recent / Previous tabs, Export CSV, Share CSV)
 └─ Tab 4 ProfileTab
      ├─ My UPI QR card, services, documents viewer, Pair browser dialog
      ├─ Complaints & Reviews → ProviderFeedbackScreen
      └─ Language dialog, Help dialog, Logout → LoginScreen
```

### 4.3 Customer website

```text
/ (HomeView: Navbar + Hero + search + LiveStats + categories + popular + journey + voice + verified + testimonials + Footer)
 ├─ /services (ServicesExplorer with filters)
 │    └─ /services/[slug] (detail header + tabs + BookingBox + related)
 │         └─ /services/[slug]/providers (customize, address, nearby pros, review, Create booking)
 │              └─ /track/[bookingId]
 ├─ /book/[serviceId]/[providerId] (direct provider booking flow → /track/[bookingId])
 ├─ /login (phone → OTP → optional Pair browser; supports ?next=)
 ├─ /dashboard (profile, addresses, my bookings, reviews, menu)
 ├─ /how-it-works, /about, /cities, /help, /refer, /terms, /privacy, /delete-account, /kaamdaar
 └─ /provider (Provider portal; separate auth)
```

### 4.4 Admin & Super Admin

```text
/admin/login → /admin (Dashboard)
/admin/[section] → AdminShell + SectionClient (generic table/forms) OR special client:
   provider-payments, payment-confirmations, customer-complaints → dedicated clients
/admin/live-locations, /admin/postal-import, /admin/cancellation-requests, /admin/activity-log, /admin/booking-test, /admin/catalog-import, /admin/system-logs, /admin/test-login
/super-admin/login → /super-admin → /super-admin/admins, /super-admin/service-areas
```

---

## 5. Customer Android App — Screen by Screen

Source: `apps/customer_app/lib/`.

### 5.1 SplashScreen
- **Where:** `screens/auth.dart` → `SplashScreen`
- **Opened from:** `main.dart` (`home: const SplashScreen()`); `LandingScreen` also restores.
- **Layout:** Navy background `#0B2240`, centered white Kaamdaar logo (300×150), tagline "HAR KAAM TURANT" in gold, orange spinner, bottom legal block: "© Unique IT Solutions…", "Made with Love & Care…", "Terms & Privacy".
- **Behaviour:** 900 ms delay → restores session; if logged in → Home/ProfileSetup; else checks onboarding flag → Onboarding/Login.
- **Figma states:** default/loading.

### 5.2 OnboardingScreen (3 slides, first time only)
- **Where:** `screens/auth.dart` → `OnboardingScreen`, `_OnboardSlide`
- **Opened from:** Splash when no session and `kaamdaar.onboarded` is false. Also `LandingScreen` fallback.
- **Layout (new design):**
  - Top bar: small navy logo tile + "KAAMDAAR" wordmark left, **Skip** text button right.
  - Hero card (rounded 34, gradient, shadow, white decorative circles): center 156px white circle with 78px icon; four floating 48px white icon tiles at corners; "1 / 3" pill top-left.
    - Slide 1 gradient `#FF7D00 → #FFB347`, icon home-repair; title **"Har Kaam, Ek Tap Par"**, subtitle "Plumbing, AC repair, cleaning, electrical aur 50+ services. Verified professionals aapke ghar tak."; chips: 50+ Services, Verified Pros; floating icons: AC, plumbing, cleaning, bolt.
    - Slide 2 gradient `#0B2240 → #176B65`, icon voice-wave; title **"Boliye, Kaam Ho Jayega"**, subtitle "Voice se service dhoondhein aur live map par apne professional ko track karein."; chips: Voice Search, Live Tracking; floating icons: mic, map, timer, search.
    - Slide 3 gradient `#045B3A → #0E9F6E`, icon verified-user; title **"Safe, Fast, Verified"**, subtitle "OTP-verified start aur completion, UPI ya cash payment aur 3 din tak complaint support."; chips: OTP Verified, UPI & Cash; floating icons: verified, QR, support, shield.
  - Below hero: title 25px bold, subtitle 13.5 muted centered, chips row (star amber icon + label in white pill card).
  - Bottom: 3 page dots (active 26px orange, inactive 8px border), full-width `PrimaryBtn` **Next** (arrow icon) → last slide **Get Started** (check icon).
- **Behaviour:** Skip or Get Started sets onboarded flag → LoginScreen. Swipe/Next moves pages.
- **Figma states:** each of 3 pages, active/inactive dots, Skip present on all.

### 5.3 LoginScreen (customer)
- **Where:** `screens/auth.dart` → `LoginScreen`
- **Opened from:** Splash/Onboarding/Landing when logged out; Logout redirect; `ProfileSetupScreen` not needed.
- **Layout:** Top row logo tile + "KAAMDAAR / CUSTOMER APP" + green "SAFE" pill. Gradient hero card `#102A43 → #176B65` with home-repair icon tile, "Your home, your comfort.", subtext "Trusted local professionals, whenever you need them." Heading "Welcome to Kaamdaar", subtitle "Enter your mobile number to continue securely." White card: label **MOBILE NUMBER**, phone field `+91 98765 43210` (10 digits), error line, orange button **Continue with OTP**, lock line "Your number is protected with secure OTP verification." Footer Terms line + "© Unique IT Solutions • Kaamdaar".
- **Actions:** validate Indian mobile (6–9 start, 10 digits) → `POST /api/auth send_otp` → OtpScreen.
- **States:** default, typing, error, busy (spinner), disabled.

### 5.4 OtpScreen
- **Where:** `screens/auth.dart` → `OtpScreen`
- **Opened from:** LoginScreen.
- **Layout:** AppBar-like row back + "Verify mobile number". Gradient card "Almost there!" with mail icon and copy. Text "Code sent to +91 …". Card: label **ENTER 6-DIGIT OTP**, large spaced OTP field (auto-submit at 6 digits), demo OTP hint (dev builds), error, orange **Verify & Continue**, text button "Change mobile number", "Secure OTP authentication" row. Footer copyright.
- **Actions:** `POST /api/auth verify_otp` → saves session → new user: ProfileSetupScreen else HomeScreen; first-run language → `LanguageSelectionScreen(next: destination)`.
- **States:** empty, filled, auto-verifying, wrong OTP error, busy.

### 5.5 LanguageSelectionScreen (shared, in `core/app_language.dart`)
- **Where:** `core/app_language.dart` → `LanguageSelectionScreen(next: Widget)`
- **Opened from:** OtpScreen/LoginScreen when no language saved.
- **Layout:** Language cards for English, Hinglish, हिन्दी (Hindi) with check state and **Continue** button. Select → `KaamdaarLanguage.save` → pushAndRemoveUntil next destination.

### 5.6 ProfileSetupScreen
- **Where:** `screens/setup.dart` → `ProfileSetupScreen`
- **Opened from:** Splash/OtpScreen for accounts without a first name.
- **Layout:** "Ek aakhri step", verified phone pill, 3-step indicator (1 OTP done, 2 Profile active, 3 Book dim), heading "Complete your profile", form fields (first/last name, email optional etc.), error text, `PrimaryBtn` **Save & Start Booking**, helper text.
- **Actions:** `PATCH /api/users/[id]` via `Api.updateProfile`; on success → HomeScreen.
- **States:** loading, validation errors, busy.

### 5.7 LandingScreen / LocationGate
- **Where:** `screens/auth.dart` → `LandingScreen`; `core/location_gate.dart` → `LocationGate` (used for permission/location checks in flows).
- **Purpose:** Restores session directly after location gate without onboarding; if no session, routes Onboarding/Login same as Splash. `LocationGate` shows location permission/locating/error UI and retry button before letting booking flow continue.

### 5.8 HomeScreen shell
- **Where:** `screens/home.dart` → `HomeScreen`
- **Opened from:** Splash/OtpScreen/ProfileSetupScreen/LanguageSelection.
- **Layout:** `IndexedStack` of 5 tabs + floating dark glass bottom nav (blurred rounded 34, border, shadow):
  1. Home icon — "Home"
  2. Receipt icon — "Bookings"
  3. Center 66px round gradient Bot button (robot icon, white border, glow)
  4. Star icon — "Reviews"
  5. Person icon — "Profile"
  Active tab: circular `#26364D` with orange border/glow; inactive white 82%.
- **Behaviour:** Remembers last tab (`kaamdaar_customer_home_tab`), auto-restores active booking to TrackScreen on launch, polls booking state.

### 5.9 Home tab (_HomeTab)
- **Where:** `screens/home.dart` → `_HomeTab`
- **Layout top → bottom:**
  1. Header row: navy logo tile (46px, radius 14), "KAAMDAAR" + location row (pin icon, current reverse-geocoded address / "Detecting your location…", chevron), bell icon button, circular profile avatar.
  2. Greeting: "Hi {name} 👋" (22px bold).
  3. Search row: text field with animated rotating hints ("Search AC repair", "Search plumbing", …), search icon, clear button; separate orange mic button (54×54) for voice search (listening state navy with waveform icon).
  4. Active booking section (when any live booking): "Your active booking" + up to 2 cards (44px icon tile, service name, "Track your service • date • slot", status chip, chevron) → TrackScreen.
  5. Admin coupon ads: gradient green→gold card with "OFFER" pill, coupon code chip, title/description.
  6. **Top rated near you** filter (moved from top): 30px gradient amber/orange star tile + title + "Clear" (when active); horizontal pills: "All ratings" (sparkle icon), "3.5 & above", "4.0 & above", "4.5 & above" — selected pill uses orange gradient, white bold text and glow; inactive white card with amber `star_rounded` icon.
  7. Catalogue: `BlinkitStyleServiceCatalog` (below).
- **States:** loading spinner, error card + Retry, empty search state "No services match your search", empty category.
- **Search:** global match on service name, category, tagline, description, slug, including child services; every query word must match. Search hides catalogue filters and shows flat result cards with provider count label + price.

### 5.10 Service catalog (`BlinkitStyleServiceCatalog`)
- **Where:** `screens/service_discovery.dart` → `BlinkitStyleServiceCatalog`
- **Layout:**
  - Category rail: 86px horizontal list; each item 72px wide with 48px rounded-16 icon tile (active navy with orange border/white icon, inactive `cardAlt` with border), label under it, orange bottom line on active; first item "All".
  - Section header per category: category name 17px bold, right side "N collections" or "View all" when focused.
  - Subcategory chips (when category has subcategories): horizontal `ChoiceChip` list with icons; "All" first.
  - Category/service grid: 3 columns, aspect 0.59, card radius 20 with soft gradient (`card → cardAlt 55%`), border + shadow. Inside: 54px rounded-17 gradient icon/image tile, 2-line service name (10.5 bold), **text-only** count lines with tiny colored dot — "N services" (blue `#2563EB`) and "N online" (green `#059669`, red if 0). **No dark pill backgrounds behind these counts.**
- **Actions:** tapping category filters/section-swipes; tapping card opens `_CategoryBrowseScreen`.
- **States:** provider counts loading/zero, category selected/unselected, subcategory selected.
- **ProviderCountLabel:** tiny dot (green online, red 0, dim null) + text "N providers online" / "Availability checking" — text only, no background.

### 5.11 _CategoryBrowseScreen
- **Where:** `screens/service_discovery.dart` → `_CategoryBrowseScreen`
- **Opened from:** tapping any category/service card in catalog.
- **Layout:** AppBar title = category name, close icon. Body two columns:
  - Left rail 112px: vertical items (24px icon + name 10px, 3-line ellipsis), active item `cardAlt` background + 4px orange left border + orange icon + dark text.
  - Right list: service cards, radius 20, white card + border + shadow, padding 12. Card content:
    - Row: 64px rounded-18 gradient icon/image tile; name (13.5 bold, 2 lines) + rating row (amber `star_rounded` + "4.8" or "New" + tagline snippet) + `ProviderCountLabel`; right: 34px orange gradient circle with white arrow.
    - Bottom strip (`cardAlt 70%`, radius 12): "Starting ₹price" orange bold left, "View details" muted right.
- **Actions:** tap card → service bottom sheet (`onServiceTap`); provider counts auto-refresh every 30s.
- **States:** selected rail item, empty list, long names, image failed → icon fallback.

### 5.12 Service bottom sheet (`_open`)
- **Where:** `screens/home.dart` → `_open(ServiceItem)`
- **Opened from:** service card tap or search result tap.
- **Layout:** bottom sheet radius 26, drag handle, 64px icon/image tile, service name 18, "Starting ₹price" orange, tagline, `ProviderCountLabel`, full-width orange `Book Now` button with arrow.
- **Behaviour:** if provider count is 0 → "No provider available" dialog (info icon, "No provider is available right now. Please try again later.", OK). Else → ServiceDetailScreen.

### 5.13 ServiceDetailScreen
- **Where:** `screens/service.dart` → `ServiceDetailScreen`
- **Opened from:** bottom sheet "Book Now", search result.
- **Layout:** `SliverAppBar` 190px expanded navy gradient `#001C3C → #1B4179` with circular icon tile (orange icon 56). Body:
  - Service name 24 bold; rating pill (gold gradient, dark amber `star_rounded`, value or "Top rated") + "(2.5K reviews)" + price "₹… onwards" orange right.
  - Badge row: Verified Experts, Transparent Pricing, Warranty on Service (green tinted pills).
  - Segmented tabs **Overview / Pricing / FAQ**: active = orange filled radius 14 white bold text + orange shadow; inactive = `cardAlt` fill, border, dark text (**fixed invisible white/muted-on-white bug**).
  - Overview tab: description, "What's included" check list, "Not included" cancel list, duration row.
  - Pricing tab: card rows (service price/unit, Visit/diagnosis ₹0 free, Additional work "As quoted before start"), note.
  - FAQ tab: 3 FAQ cards (arrival time, guarantee, payment).
  - Bottom bar: `Book Now • ₹price` primary button → BookingScreen.
- **States:** each tab active, long text, dark mode.

### 5.14 BookingScreen ("Review Your Booking")
- **Where:** `screens/service.dart` → `BookingScreen`
- **Opened from:** ServiceDetailScreen bottom button.
- **Layout (top → bottom):**
  1. Selected service card: 46px icon tile, service name 15.5 bold, price orange.
  2. **Service type** card: title + "Premium available" amber chip; `ChoiceChip`s Both / Regular ₹price / Premium ₹price; helper text explaining Regular vs Premium.
  3. **Add related services** card (when child services exist): checkbox tiles with name, duration/Additional service, "+ ₹price"; Divider; Estimated time row.
  4. **Date & Time**: `ChoiceChip` Book Now (instant) / Schedule; if schedule → date button ("Date: dd/mm/yyyy" with calendar icon), loading spinner, slot chips (or slot error), date picker.
  5. **Address**: title + "+ Add New" button; empty card message or address list cards (radio icon, label, one-line address); tap selects address.
  6. **Notes for provider**: multiline TextField.
  7. **Coupon** card: input + Apply button; success/error message; applicable coupon `ChoiceChip`s (`CODE · name`), selected green tint.
  8. **Bill card** rows: Service amount, Coupon discount (if any), Taxable amount, CGST (2.5%), SGST (2.5%), Total GST (5%), divider, **Grand total payable** bold.
  9. Error text (red) + full-width `PrimaryBtn` **Confirm Booking** (busy spinner).
- **Actions:** `_confirm()` validates login/address/slot/GPS; instant booking uses fresh GPS only as dispatch `originPoint` while keeping the **chosen address** as booking address; creates booking (`POST /api/bookings`) with amount, tier, coupon, sub-services, originPoint, notes; scheduled shows confirmation dialog; then TrackScreen.
- **States:** loaded, loading, no addresses, adding address dialog (house/street text → Save uses current GPS + reverse geocode), validation errors, busy, schedule date/slot states, coupon applied/failed, chip selected/unselected.

### 5.15 Add Address dialog (from BookingScreen)
- **Opened from:** "+ Add New".
- **Layout:** title "Add Address", instructions "Save this address while you are physically at the service location so we can pin it accurately.", multiline field "House no, Street, Area, City", Cancel/Save buttons. Uses GPS + reverse geocode; saves label Home, city/pincode auto.

### 5.16 TrackScreen (live booking tracking)
- **Where:** `screens/tracking.dart` → `TrackScreen`
- **Opened from:** Home active booking card, Bookings list, Reviews list, BookingScreen after confirm, active booking auto-restore, notifications/deep links.
- **AppBar:** booking service name, refresh button.
- **Layout by state (single scrollable list, 16px padding):**

#### A. Searching state (`status == dispatched`, no failure) — NEW design
1. **Map card (replaces blue card):** 310px rounded-22 card, `FlutterMap` OpenStreetMap tiles centered on booking origin/address (fallback Jaipur 26.9124, 75.7873), non-interactive, zoom 14.
   - Customer location marker: pulsing radar — two expanding blue rings + 36px blue circle with white `my_location` icon and glow (`_RadarPulse` animation 1.8s loop).
   - Nearby providers: fetched from `GET /api/providers?serviceId=…&lat=…&lng=…&radiusKm=5` every ~10s; each shown as 38px white circle marker with green border and provider name initial.
   - Floating top overlay (card white 96%, radius 14, shadow): small orange spinner + **"Searching nearby providers…"** bold 13 + subtitle "N providers nearby • map par dikh rahe hain" (or "Aapke aas-paas ke providers dekhe ja rahe hain").
2. **Searching info card (below map):** 42px orange-tint tile with radar icon; title "Searching for nearby providers…"; subtext ring message ("N km ring ke providers ko request bheji ja rahi hai."); row of 3 stat tiles (`cardAlt` radius 13): **Time left** (mm:ss from server clock), **Radius** (ring / 5 km), **Notified** (count).
3. No "Submit Complaint" card on this screen.

#### B. Search failed (`dispatchFailedAt != null`)
- Dark red card `#4A2B2E` radius 20: error icon, title "No Nearby Provider Found" (or booking.dispatchFailedMessage), message explaining no provider accepted in 5 minutes + support hint.
- Then **Booking details** card: Service, Date & slot, Address, Base price, GST (5%), Total (bold).

#### C. Other statuses
- Gradient navy status card: status icon (truck / verified / check / cancel), status label white 17px, activity line, optional "Arriving in ~N min" pill.
- Active service timer card (status in_progress / pending_confirm): timer icon tile, "Service timer", "Synced with your professional's work start time", right monospace `HH:MM:SS` orange (server clock).
- Scheduled controls card (scheduled/accepted/dispatched scheduled mode): title "Scheduled booking", selected slot, change-window note, Reschedule + Cancel booking buttons (allowed until 2h before slot).
- Provider card: avatar/initials, name, star rating + jobs, "Verified • Background checked", call icon, police-verified row + View certificate button; if no provider yet → info row "We are notifying verified professionals near you…".
- Add more services card (accepted/scheduled/enroute/arrived/in_progress): title changes for running job; description; outlined button **Add Service to Cart** / **Add Service During Work** → dialog with provider's available services, checkboxes, added total, Add to this booking.
- Live map card (when provider live location exists): title "Professional live location", update age, ETA, 250px map with provider bike marker + red destination pin + OSM attribution.
- Stepper card: Assigned → On Way → Arrived → Started → Completed (orange dots/lines).
- **Service Address card:** title "Service Address", chosen address one-line, divider, date • slot, StatusChip, optional note.
- **Complaint card** (hidden while searching):
  - Default: title "Need help with this booking?", helper "Raise a complaint and attach photos as evidence (up to 3 files).", multiline textarea (3000 chars), outlined **Attach evidence** button (max 3 images), file names, full-width **Submit complaint** button (busy state).
  - Submitted state: green success card.
  - Completed > 3 days: closed card with lock icon + "Complaint window is closed. A complaint can be raised only within 3 days of service completion."
- Additional work approval card (in_progress with pending proposal): title, explanation (customer-added vs provider quote), item rows (name × qty, price), total lines, **Customer approval OTP** large orange, hint, Cancel/Reject button.
- Payment method card (completed, unpaid): title "Choose Payment Method", "Total payable: ₹…", reported state message + reference; otherwise Cash / UPI buttons; selected UPI expands:
  - Header "Scan & pay ₹…", note "Amount QR mein pehle se bhara hua hai — {provider}", dynamic QR image `GET /api/bookings/[id]/payment-qr` (210px), "Provider ka uploaded QR" (132px), payable amount + UPI ID line, UPI reference TextField, button **I have paid — submit reference**, footnote about 10% wallet commission.
  - Cash selected: text "Cash mein ₹… provider ko dein…".
- Invoice card (completed): title Invoice + status label (PAID / ADMIN VERIFICATION PENDING / PAYMENT UNDER REVIEW / PAYMENT PENDING), booking #, service items, base price, discount, taxable, CGST 2.5%, SGST 2.5%, Total GST 5%, grand total bold, payment method/status/reference, outlined **Download / Share Invoice PDF**.
- Review card (paid): if no review → "Rate Your Experience" with 5-star rows (rounded stars, amber fill) for Professional and Service, comment field, **Submit Review**; if review exists and edit left → "Edit Your Review" + Save One-Time Edit; after edit → locked summary card.
- Dialogs: start/completion OTP dialog (large selectable OTP, 5-minute validity note), "Thanks for choosing Kaamdaar!" post-payment dialog, confirm dialogs (cancel booking, reject additional work).
- Bottom bar: Cancel Booking outlined red button (live, not in progress/pending_confirm) or Back to Home.

**APIs:** `GET /api/bookings/[id]` (4s polling with `serverNow`), `PATCH /api/bookings/[id]` (payment method, reference, cancel), `POST /api/bookings/[id]/cart`, `PATCH /api/bookings/[id]/additional-work`, `POST /api/complaints`, `POST /api/reviews`, `GET /api/bookings/[id]/invoice`.

**Figma states to draw:** searching map, searching info, search failed, scheduled, accepted, enroute with map, arrived with start OTP, in_progress with timer + add-ons + additional work approval, pending_confirm with completion OTP, completed unpaid (cash/UPI), completed paid with invoice + review, complaint open/closed/submitted.

### 5.17 BookingsScreen
- **Where:** `screens/bookings.dart` → `BookingsScreen`
- **Opened from:** Home bottom nav Tab 1, Profile "My Bookings".
- **Layout:** AppBar "My Bookings". Filter chips row (horizontal): **All** / **Upcoming** (live) / **Completed** (not live), active navy fill white text. List of booking cards: service icon tile, service name, status chip, date/slot/address line, amount, price, action row (**Cancel** red outlined for cancellable, **View details** orange) → TrackScreen.
- **States:** loading, error + Retry, empty "No bookings yet", tabs.

### 5.18 CustomerReviewsScreen
- **Where:** `screens/home.dart` → `CustomerReviewsScreen`
- **Opened from:** Home bottom nav Tab 3 (Reviews).
- **Layout:** AppBar "Your Reviews"; list of completed bookings: orange tint star tile, service name, "Your rating: X / 5" or "Tap to rate your experience", chevron → TrackScreen. Empty state: large star icon, "Your reviews will appear here", helper text. Loading/error states.

### 5.19 NotificationsScreen
- **Where:** `screens/notifications.dart` → `NotificationsScreen`
- **Opened from:** Home header bell icon.
- **Layout:** AppBar "Notifications" + mark-all-read action. List of notification cards: icon (support-agent if complaint, else bell), title/message, complaint ID green line when present, date/time line, unread indicator; empty state "You are all caught up" + "Booking and support updates will appear here."
- **API:** `GET/POST /api/notifications` (read status).

### 5.20 ProfileScreen
- **Where:** `screens/profile.dart` → `ProfileScreen`
- **Opened from:** Home bottom nav Tab 4 or avatar.
- **Layout:** Profile header card (avatar/photo, name, phone, verified badge, stats row: Rating 4.8 / Bookings / etc.); list tiles/cards:
  - My Bookings → BookingsScreen
  - Saved Addresses → AddressesScreen
  - Notifications switch (On/Off subtitle)
  - Dark mode switch
  - Payment Methods (placeholder)
  - Language / Bhasha → 3-option dialog
  - Pair Web Browser → 6-char pairing code dialog (expires 3 minutes)
  - Help & Support → dialog bullets + support@kaamdaar.in
  - Terms & Privacy (placeholder link)
  - Logout (red) → confirm dialog → LoginScreen
- **Dialogs:** Pair browser, language picker (English/Hinglish/Hindi with check), logout confirm.
- **States:** loading, error + Retry, logged out.

### 5.21 AddressesScreen + AddressForm
- **Where:** `screens/profile.dart` → `AddressesScreen`, `AddressForm`
- **Opened from:** Profile "Saved Addresses".
- **Layout:** AppBar "Saved Addresses". List of saved address cards: label, one-line address, Default chip, edit/delete actions; bottom **Add New Address** primary button. Empty state message.
- **AddressForm** (full screen/bottom form): title "Add Address"/edit, label chips (Home/Work/Other), house/street field, area, city, pincode (6-digit validation), map pin status, **Auto Detect Location** button, **Save Address** primary button; validation note "Only valid 6-digit Indian PIN codes are accepted."

### 5.22 Kaamdaar Bot sheet + Mobile booking flow
- **Where:** `widgets/kaamdaar_bot.dart` (`_KaamdaarBotSheet`, `showKaamdaarBotSheet`), `widgets/kaamdaar_mobile_booking_flow.dart` (`KaamdaarMobileBookingFlow`)
- **Opened from:** center Bot button in bottom nav.
- **Bot layout:** full-height sheet; gradient header "Kaamdaar Bot" / "आपका सेवा साथी"; chat bubbles for user/assistant; voice mic control; quick embedded booking flow when intent is booking; input "अपना सवाल लिखें..." + send icon. Calls `POST /api/assistant` with message history.
- **Embedded booking flow (steps):** service selection → mode (instant/scheduled) → address → date/slots → confirm → booking created. Shows errors (login required, no saved address, missing map pin, no slots).

### 5.23 Customer app dialogs & sheets inventory
- Bottom sheet service detail, Add Address dialog, OTP dialog, Thanks dialog, complaint evidence picker, add-services dialog, bot sheet, language dialog, pairing dialog, help dialog, logout dialog, cancel-booking confirm, reject extra work confirm.

---

## 6. Provider Android App — Screen by Screen

Source: `apps/provider_app/lib/`.

### 6.1 SplashScreen
- **Where:** `screens/auth.dart` → `SplashScreen`
- **Layout:** `greenDark` background, white logo 300×150, "PROVIDER" white pill, gold "HAR KAAM TURANT", white spinner, bottom legal block. Restores session → ProviderShell else LoginScreen.

### 6.2 OnboardingScreen (existing, currently not on Splash path)
- **Where:** `screens/auth.dart` → `OnboardingScreen`
- **Content:** 3 slides with green tint circle icon: "Get Service Requests Near You", "Manage Jobs Easily", "Secure Payments"; dots; Skip + Next/Get Started. Splash currently jumps straight to LoginScreen; keep in design library if you want to enable it later.

### 6.3 LoginScreen (phone + OTP in one screen)
- **Where:** `screens/auth.dart` → `LoginScreen`
- **Opened from:** Splash when logged out; Logout redirect.
- **Layout:** top brand row logo tile + "KAAMDAAR / PARTNER NETWORK" + "PARTNER" pill; gradient hero `#102A43 → #176B65` with premium icon, "Your skills.\nYour earning.", subtext; heading "Welcome, Partner" or "Verify your number"; card with label REGISTERED MOBILE NUMBER → phone field, or 6-DIGIT OTP field; demo OTP hint; error box; green `Send OTP` / `Verify & Continue` button; "Change mobile number"; lock line; footer legal.
- **Flow:** send OTP → verify → check `Api.me` → missing provider: RegistrationScreen; existing: ProviderShell; first-run language → LanguageSelectionScreen.

### 6.4 RegistrationScreen
- **Where:** `screens/auth.dart` → `RegistrationScreen`
- **Layout:** AppBar "Create Your Profile"; "Basic details to get started"; fields Full name, Experience dropdown (0-1, 1-3, 3-5, 5+ years), Area / locality + City (default Jaipur), radius helper text; "Select service categories" + `FilterChip` grid from catalogue; error text; `PrimaryBtn` **Continue to KYC**; KYC document note.
- **Actions:** requires GPS permission/service → `POST /api/providers` → ProviderShell.

### 6.5 ProviderShell bottom navigation
- **Where:** `screens/home.dart` → `ProviderShell`
- **Tabs (5):** Home (dashboard), Jobs ("Kaam"), Cancelled (Missed/Cancelled), Wallet, Profile. Floating dark glass bar with active glowing circle; keeps visited tab states; watches offers via `JobAlertCenter` and FCM.

### 6.6 DashboardTab
- **Where:** `screens/home.dart` → `DashboardTab`, `_OfferCard`
- **Layout:** greeting header ("Good morning, Name!"), online/offline card with green switch + status title/subtitle (busy state "On a job — Busy") and availability; 2×2 stat grid: Today Jobs, Today Earnings, Rating (reviews), Wallet Balance; missed-today info row; tabs/sections for **New Service Requests** (count badge) and **Ongoing Job**.
  - Offer cards: customer/service info, distance, payout/amount, countdown timer, Accept / Decline actions.
  - Active job cards: service, status, timer, tap → JobDetailScreen.
- **States:** loading, error + Retry, online/offline, no offers message ("Abhi koi request nahi. Online rahein — aapke 3 km radius me booking aate hi yahan aa jayegi."), busy job.

### 6.7 JobsTab
- **Where:** `screens/home.dart` → `JobsTab`
- **Layout:** title "My Jobs", ChoiceChips **Ongoing** / **Completed** (or All-like live vs not live), list job cards with service name, date/slot, amount, status, timer → tap opens JobDetailScreen. Empty "No jobs here yet", loading/error states.

### 6.8 MissedBookingsTab ("Cancelled & Missed")
- **Where:** `screens/home.dart` → `MissedBookingsTab`
- **Layout:** title "Cancelled Bookings & Missed", subtitle, 3 stat cards (Today / 7 days / 30 days, red numbers); filter card: Date range, Outcome (All / Missed — no response / Cancelled by Provider), Service, Search booking/service/customer; result cards with missed/rejected icon, service, booking id · phone, date/time, StatusChip, amount. Empty message.
- **Data:** `GET /api/bookings?providerId=` filtered by `missedProviderIds` / `rejectedProviderIds`.

### 6.9 WalletTab
- **Where:** `screens/home.dart` → `WalletTab`
- **Opened from:** bottom nav Wallet.
- **Layout:**
  1. Title "My Wallet".
  2. Gradient balance card (`greenDark → flame`): label **Current Balance** (white 70%, semibold), large amount 30px bold, note "Wallet top-ups are processed by Admin after payment verification.", minimum balance note "Minimum balance ₹200 — 10% commission is debited after every paid job."
  3. Two-tab segmented control in `cardAlt` rounded 17: **Recent Transactions** (count badge, subtitle "Last 30 days") and **Previous Transactions** (count, "Older than 30 days"). Active tab green fill with white text + glow.
  4. Transaction list (current tab): card rows with 38px rounded-12 icon tile (green down-arrow for credit, red up-arrow for debit), note/title, date/time · kind, right column signed amount (+/−) and "Bal ₹…" small; empty card "No recent transactions"/"No previous transactions".
  5. **Export & Share** card: title with description icon, helper "Download all transactions as CSV or share the CSV file.", two buttons — outlined **Export CSV** (download icon) and filled green **Share CSV** (share icon, spinner while exporting).
- **Behaviour:** Export writes `kaamdaar-wallet-transactions-YYYYMMDD-HHMM.csv` in Downloads/App Documents and shows snackbar path; Share opens system share sheet with the CSV file (`share_plus`). Disabled when no transactions.
- **Data:** `GET /api/wallets/[providerId]` → `{ wallet, txns, minimum }`.

### 6.10 ProfileTab
- **Where:** `screens/home.dart` → `ProfileTab`
- **Layout:** profile card (avatar photo/initials, name, phone, star rating, jobs count, Verified/KYC status pill); **My UPI QR** card (green border: title, UPI ID or "UPI ID Admin dwara set kiya jayega.", 190px QR image on white rounded 12, pending note, explanation of full payment + 10% wallet commission); "Services you provide" card with service chips + city + experience; **My documents** card with 4 rows (Aadhaar card, Driving licence, Police verification certificate, Address proof — thumbnail/icon, View or Not uploaded); tiles: Complaints & Reviews → ProviderFeedbackScreen, Language / Bhasha, Pair Web Browser, Help & Support, Logout (red).
- **Document viewer:** bottom sheet with title, image zoom or PDF open button.
- **Dialogs:** pair browser code, language picker, help bullets, logout confirm.
- **States:** loading, error + Retry, missing QR, image errors.

### 6.11 JobDetailScreen
- **Where:** `screens/job.dart` → `JobDetailScreen`
- **Opened from:** Dashboard active job / offer accept, JobsTab card, JobAlertCenter.
- **Layout / sections:** AppBar "Job Details" + status; online-class note card when applicable; header status card; **work timer card**; **navigation/turn-by-turn card** (OSRM route map, next-turn label, "I Have Arrived" etc.); customer card (name, booking #, call); **Service Address card** (address, View customer location / Navigate button, date • slot, customer note); **Enter Customer OTP** card (start OTP); waiting completion OTP card ("Verify & Close Job"); invoice card (items, base, GST, total, payment method/status/reference, note "Full ₹… customer se collect hota hai…"); rate customer card (optional stars + text + Submit Customer Rating); primary action bar at bottom varies by status (Start Online Class / I Have Arrived / Start Service with OTP / Request Completion OTP / Verify & Close Job / Collect Payment etc.).
- **Dialogs:** additional work quote (item name, rate, quantity, add item, quote total, Send quote to customer), customer approval OTP (Verify & add work), payment collection (Cash / UPI — PhonePe with UTR reference, "Continue"), cancel job reason ("Cancel job (reason required)", Keep job / Send to Admin), completed success dialog with net earnings.
- **APIs:** `GET/PATCH /api/bookings/[id]` (status changes, OTP, payment report, add-ons, reviews).

### 6.12 JobAlertScreen
- **Where:** `screens/job_alert.dart` → `JobAlertScreen`; triggered by `core/job_alerts.dart` (`JobAlertCenter`)
- **Layout:** incoming request alert with service/customer/distance/payout, countdown ring/timer, Accept / Decline actions, sound/vibration while alive. Accept → JobDetailScreen; decline/missed recorded in history.

### 6.13 ProviderFeedbackScreen
- **Where:** `screens/feedback.dart` → `ProviderFeedbackScreen`
- **Opened from:** ProfileTab "Complaints & Reviews".
- **Layout:** tabs/sections for complaints linked to provider bookings and customer reviews; complaint cards with status/admin response; review cards with stars; optional customer rating edit once. Empty states ("No complaints linked to your bookings.", "No customer reviews yet.").

---

## 7. Customer Website — Screen by Screen

Shared chrome: `components/Navbar.tsx` (logo, links, language switch, profile/login button, mobile menu), `Footer.tsx`, `AppProvider.tsx` (session, location, language, catalog, toasts), `ConsentNotice.tsx`, `LocationNotice.tsx`, `LocationButton.tsx`, `PlacementAds.tsx`, `DispatchMap.tsx` (OpenStreetMap), `LiveStats.tsx`, `Assistant.tsx` (floating chat bot).

### 7.1 `/` — Home (`src/app/page.tsx` → `HomeView.tsx`)
- **Layout sections:** Navbar → Hero (badge, large headline with accent, subheading, `HeroSearch` / search bar, location button, CTA buttons, hero artwork/stats) → `LiveStats` strip → **All Categories** heading + subtitle + category tiles → **Popular services** heading + subtitle + service card grid (`ServiceCard`) → **Your Kaamdaar journey** 4 steps → Voice booking feature section → Verified/trust section with checklist → Testimonials → Help link → Footer.
- **Interactions:** search routes to `/services?q=…`; category tile → `/services?category=…`; service card → `/services/[slug]`; location button requests GPS and updates delivery area; language switch EN/HI.
- **States:** logged in/out, location denied, loading stats.

### 7.2 `/services` — All services (ServicesHero + PlacementAds + ServicesExplorer)
- **Layout:** `ServicesHero` search/header → placement ads → two-column: **filters sidebar** (264px) + results grid.
  - Sidebar: **Filters** heading + Clear all; Category list with counts; Subcategory list; Price max; Tier (All / Regular / Premium); Minimum rating (stars); active filter count.
  - Results: search query chips, active filters, sort/count, service cards (image/icon, name, tagline, rating, price, tier badge, provider count, CTA). Empty state.
  - Mobile: filters become drawer/top controls.
- **URL params:** `q`, `category`, `tier`, etc.

### 7.3 `/services/[slug]` — Service detail (`src/app/services/[slug]/page.tsx`)
- **Layout:** `ServiceDetailHeader` (breadcrumbs, title, rating, price, badges, tier selector) → `ServiceTabs` (Overview includes/excludes/description, Pricing table, FAQ) → `BookingBox` (price summary, tier, CTA to choose provider/continue; prompts profile completion/login) → `RelatedServices` carousel/grid → Footer. Suspense skeleton while loading.
- **Opened from:** home service cards, services explorer, related services.
- **Actions:** “Book Now” → `/services/[slug]/providers` (with selected tier/address) or login.

### 7.4 `/services/[slug]/providers` — Customize, address & nearby providers (`ProvidersPageClient.tsx`)
- **Opened from:** Service detail CTA / Book Now.
- **Layout / steps:**
  1. Header with service name + back.
  2. **Customize your service:** add sub-services/quantity, tier preference (Regular / Premium), price breakdown.
  3. Delivery/address section: saved address picker (`AddressFields`), current location button, or **Online class details** for online services (class level, schedule).
  4. **Nearby Premium & Regular Pros:** list of matched providers with avatar, name, rating/reviews, jobs, distance, tier badge, hourly rate, verified/police badges, service count; selected state. Empty/not serviceable state.
  5. **Booking review / summary panel:** service amount, add-ons, coupon, GST 5%, grand total, notes; **Confirm booking** button.
  6. On success → redirect `/track/[bookingId]`.
- **States:** profile incomplete banner, login prompt, locating, address form (temp address), no provider nearby, scheduler mode (instant vs scheduled date/slots), loading/errors.

### 7.5 `/book/[serviceId]/[providerId]` — Direct provider booking (`BookFlowClient.tsx`)
- **Opened from:** provider-specific links/legacy booking CTA.
- **Layout:** title + service summary; `Stepper` (service/address/schedule/review); booking mode cards **Instant / Scheduled / Recurring** with hints; address selection + add new; date picker + time slots; notes; coupon; price summary (base + GST = total); review/confirm.
- **Actions:** `createBooking` → `router.push('/track/[id]')`; redirects `/login?next=/book/...` when not signed in.
- **States:** not found, loading, auth required, slot loading/error, busy.

### 7.6 `/track/[bookingId]` — Live tracking (`TrackPageClient.tsx`)
- **Opened from:** booking confirmation, dashboard bookings, active booking link.
- **Layout:** page header service name + status pill → online-class step pills when online service → status/search card with dispatch countdown/ring info → **map** (dispatch map / live provider location with provider marker + destination) → activity timeline → provider card (avatar, name, rating, call) → **Amount details** (base, discount, GST split, total) → **Extra work approval** card (items, total, OTP, approve/reject) → **Choose payment method** (Cash / UPI with dynamic QR + uploaded QR + UPI ID + reference input + submit) → paid success state → **Booking details** (service, address, date/slot, notes) → complaint section (3-day window enforced server-side) → invoice PDF download → review panel (`BookingReviewPanel`: Professional/Service stars, text, edit-once rule) → footer.
- **States:** login required screen, booking not found, searching, failed (No Nearby Provider Found), accepted/enroute/arrived/in_progress/pending_confirm/completed/cancelled, OTP modal, payment states, complaint open/closed/submitted.

### 7.7 `/login` — Customer login
- **Layout:** brand panel + form card; steps: phone → OTP (6 boxes/single input) → optional **Pair this browser** code step; phone field with +91, error box, Send OTP / Verify buttons, resend hint, Terms & Privacy links, footer.
- **Behaviour:** `POST /api/auth` actions `send_otp` / `verify_otp`; redirects to `?next=` or `/dashboard`.

### 7.8 `/dashboard` — Customer account
- **Layout:** page heading + profile avatar; profile-complete warning banner (amber) when name missing; sections:
  - `ProfileMenu` / tabs: Profile, Addresses, My Bookings, Reviews.
  - `ProfileDetails`: photo change (`Change photo`), first/last name, email, phone (verified), edit/save.
  - `AddressBook`: saved address cards with Default badge, add/edit/delete (`AddressFields`, map pin).
  - `MyBookings`: tabs (Upcoming / Completed / Cancelled etc.), booking cards, status chips, cancel/review/view actions → `/track/[id]`.
  - `BookingReviewPanel`: rate provider & service (stars), text, Edit once / Edit used lock rule.
- **States:** not logged in prompt, loading profile/bookings, empty lists, errors.

### 7.9 Other public pages
| Route | Source | Content |
|---|---|---|
| `/how-it-works` | `HowItWorksPage.tsx` via `src/app/how-it-works/page.tsx` | Step-by-step "Get your task done today" journey, illustrations, FAQs, CTA |
| `/about` | `AboutContent.tsx` | Brand story, mission, values, team/company info (Unique IT Solutions) |
| `/cities` | `AreasWeServe.tsx` + page | City/service area coverage cards |
| `/help` | `HelpView.tsx` + `InfoPage` | Help topics, FAQ accordions, raise complaint (mailto support@kaamdaar.in), contact support |
| `/refer` | `src/app/refer/page.tsx` | Referral program info + referral code/share |
| `/terms` | `LegalContent.tsx` | Terms & conditions |
| `/privacy` | `LegalContent.tsx` | Privacy policy |
| `/delete-account` | `src/app/delete-account/page.tsx` | Account deletion info/request |
| `/kaamdaar` | `src/app/kaamdaar/page.tsx` | Kaamdaar landing/assistant entry page |
| `/profile` | redirect page | Redirects to `/dashboard` |

---

## 8. Provider Website (`/provider`)

Source: `src/app/provider/page.tsx` → `ProviderPortalPage`.

- **Auth:** provider phone login + OTP inside portal (if not signed in), pairing option.
- **Layout sections:**
  - Header with Kaamdaar logo, provider name, online/offline availability toggle, refresh, logout.
  - **KYC / account status** banner and profile summary (rating, jobs, city, services).
  - **Incoming offer modal** (fullscreen overlay `bg-slate-950/70`): "Kaamdaar · Incoming request" / "New service request", service, customer, distance, amount, countdown ring, Accept / Decline, sound alert.
  - **Active job panel:** status, timer, start/completion OTP, navigation/live map, payment collection (Cash / UPI with reference), add-on quote, cancel request.
  - **Jobs list/tabs** (new offers, ongoing, completed, cancelled/missed) with filters.
  - **Wallet panel:** balance card, transaction list, minimum balance note, top-up request form/status, UPI QR preview.
  - **Profile / documents:** Aadhaar/PAN/photo status, UPI ID & uploaded QR.
- **APIs used:** `/api/auth`, `/api/providers/me`, `/api/bookings?providerId=`, `/api/wallets/[id]`, `/api/wallet-topups`, `/api/providers/device-token`, `/api/bookings/[id]`.
- **States:** login, loading, no profile, offline/online, empty offers/jobs/txns, error banners, modal offer.

---

## 9. Admin Panel

Source: `src/app/admin/**`, components in `src/components/admin/**`.

### 9.1 `/admin/login`
- **Source:** `src/app/admin/login/page.tsx`
- **Layout:** centered card on light/dark branded background, Kaamdaar logo, email + password fields, show/hide password, error alert, **Sign in** button with spinner, security note, link back to site. Uses `POST /api/admin/login` (session cookie).
- **States:** default, invalid credentials, loading, locked/error.

### 9.2 Admin shell (`components/admin/AdminShell.tsx`)
- **Layout:** fixed left dark/light sidebar with grouped nav from `NAV` (`src/lib/admin/sections.ts`), icons per item, active highlight, collapse control (mobile drawer), site name; top bar with page title/breadcrumb, search, **notifications bell** (`AdminNotificationsBell` with unread dropdown), admin avatar/name + logout; content area with light background and cards. Permissions filter nav items (`src/lib/admin/permissions.ts`).
- **Icons:** Lucide icon names in NAV (LayoutDashboard, List, Monitor, MapPin, CircleX, ClipboardCheck, FileText, ShieldCheck, User, UserX, Contact, Headset, Wrench, IdCard, Banknote, CreditCard, Star, FileSpreadsheet, Grid3X3, ListTree, Tag, Wallet, ChartPie, ImageIcon, Settings, CircleHelp, Bell, ChartBar, Lightbulb, Users, Shield).

### 9.3 `/admin` — Dashboard (`src/app/admin/(panel)/page.tsx`)
- **Header:** title, date range selector "Last 30 Days", **Export Report** button.
- **Sections:** metric cards row (revenue, commission, bookings, users/providers; deltas); **Today at a Glance** stat strip (auto-refresh 20s); **Live Pro Tracking** map (`LiveTrackMap` with provider + destination); charts (`BarChart`, `LineChart`, `ChartLegend`); **Top Services** card (`TopServicesCard`); live bookings table/links; quick links; auto-refresh indicators.

### 9.4 Generic section route `/admin/[section]`
- `src/app/admin/(panel)/[section]/page.tsx` chooses:
  - `provider-payments` → `ProviderPaymentsClient` (joining payment verifications)
  - `payment-confirmations` → `BookingPaymentConfirmationsClient` (Cash vs UPI totals, GST, provider commission summary cards, pending reports list, Verify/Dispute actions, verification rule note)
  - `customer-complaints` → `CustomerComplaintsClient` (complaint rows, status, admin response, evidence preview)
  - everything else → `SectionClient` with server-built definition from `src/server/sections.ts` (supports table, forms, CSV export, row actions, filters).
- **Special client pages:** `CatalogImportClient.tsx` (Excel/CSV import upload, preview, mapping), `SystemLogsClient.tsx` (log viewer), `src/components/admin/registry.tsx` (widget registry), `widgets.tsx` (WidgetCard, StatStrip, AutoRefresh, PageHeader), `tracking.tsx` (ActivityLog, LiveTrackMap).

### 9.5 Sidebar sections (from `NAV`)
| Group | Slug | Label | Notes |
|---|---|---|---|
| — | `` (root) | Dashboard | `/admin` |
| **Bookings** | `all-bookings` | All Bookings | table + filters |
| | `live-bookings` | Live Bookings | active only |
| | `live-locations` | Live Locations | live map page |
| | `cancelled-bookings` | Cancelled Bookings | table |
| | `cancellation-requests` | Cancellation Requests | provider cancellation approvals |
| | `missed-bookings` | Missed Bookings | offers missed by providers |
| **System & Audit** | `system-logs` | System Logs | dedicated page |
| | `test-login` | Test Login / OTP | demo OTP panel |
| **Customers** | `customers` | Customers | list/details/block |
| | `suspended-accounts` | Suspended Accounts | unblock action |
| | `customer-details` | Customer Details | profile lookup |
| | `customer-complaints` | Customer Complaints | dedicated support client |
| **Providers** | `service-providers` | Service Providers | list/KYC/status |
| | `provider-details` | Provider Details | profile + documents |
| | `kyc-queue` | KYC Queue | approve/reject docs |
| | `provider-payouts` | Provider Payouts | payout requests |
| | `provider-payments` | Joining Payments | dedicated client |
| | `reviews` | Reviews | moderation/list |
| **Services** | `catalog-import` | Import Excel Catalogue | upload panel |
| | `categories` | Categories | CRUD + icon/order |
| | `services` | Services | CRUD |
| | `subcategories` | Subcategories | CRUD |
| | `sub-services` | Service Details | child services |
| | `pricing-commission` | Pricing & Commission | base/commission config |
| **Finance** | `invoices` | Invoices | list/download |
| | `payments` | Payments | payments overview |
| | `payment-confirmations` | Booking Payment Checks | dedicated verification client |
| | `wallet-transactions` | Wallet Transactions | ledger |
| | `commission-revenue` | Commission & Revenue | totals by period |
| | `coupons` | Coupons | CRUD |
| | `coupon-ads` | Coupon Ads | home banner ads |
| | `gst-settings` | GST & Tax Settings | GST rate/enabled |
| | `gst-reports` | GST Reports | tax summaries |
| **CMS & Content** | `banners` | Banners | CRUD |
| | `faqs` | FAQs | CRUD |
| — | `notifications` | Notifications | send/history |
| — | `pages` | Pages | static content |
| **Reports & Analytics** | `reports` | Reports | analytics tables/charts |
| | `insights` | Insights | trends |
| **Testing** | `booking-test` | Dispatch Test Page | manual test booking + notified providers |
| **Settings** | `admin-users` | Admin Users | admins CRUD |
| | `roles-permissions` | Roles & Permissions | permission matrix |
| | `system-settings` | System Settings | global config |
| | `service-areas` | Service Areas | polygons/cities |

### 9.6 Additional admin routes
| Route | Source | Purpose |
|---|---|---|
| `/admin/activity-log` | `admin/(panel)/activity-log/page.tsx` | Last 80 events + audit widgets |
| `/admin/cancellation-requests` | `admin/(panel)/cancellation-requests/page.tsx` | Provider cancellation request approve/reject |
| `/admin/catalog-import` | `admin/(panel)/catalog-import/page.tsx` | Catalogue import |
| `/admin/system-logs` | `admin/(panel)/system-logs/page.tsx` | System log console |
| `/admin/test-login` | `admin/(panel)/test-login/page.tsx` | Shared test OTP + allowlisted phones |
| `/admin/booking-test` | `admin/(panel)/booking-test/page.tsx` | Dispatch test page (services, booking, notified providers) |
| `/admin/live-locations` | `admin/live-locations/page.tsx` | Fullscreen live provider + booking map |
| `/admin/postal-import` | `admin/postal-import/page.tsx` | PIN code / postal data import |

### 9.7 Super Admin
| Route | Source | Layout / purpose |
|---|---|---|
| `/super-admin/login` | `src/app/super-admin/login/page.tsx` | Email/OTP or password login for super admin |
| `/super-admin` | `SuperAdminDashboard.tsx` | Heading "Super Admin Dashboard"; queue cards (KYC pending, Payment checks, Open complaints, Payouts pending); finance & trust shortcut grid (Payments & Wallets, Provider Payouts, KYC, Reviews, Complaints); counts platform health; suspended accounts panel; global management shortcuts; recent bookings with search; recent audit activity; top services / bookings by location / platform health charts |
| `/super-admin/admins` | `SuperAdminAdmins.tsx` | Admin users list + create/edit, permission checkboxes (bookings, customers, providers, services, finance, cms, reports, settings, admins, complaints, operations) |
| `/super-admin/service-areas` | `SuperAdminServiceAreas.tsx` | Service area polygons/cities management |

---

## 10. API Endpoint Map (for data states & prototypes)

### Auth / session
| Method | Path | Use |
|---|---|---|
| POST | `/api/auth` | `send_otp`, `verify_otp`, `dev_verify` (roles customer/provider, platforms web/mobile_app) |
| GET/DELETE | `/api/auth/session` | Current session / logout |
| POST | `/api/auth/session/pairing` | Pair web browser code |
| POST | `/api/auth/pair` | Complete browser pairing |
| GET/POST | `/api/auth/dev-mode` | Dev-mode flag |
| POST | `/api/admin/login`, `/api/admin/logout`, GET `/api/admin/me` | Admin auth |
| POST | `/api/super-admin/login`, `/logout`, `/otp/send`, `/otp/verify` | Super admin auth |

### Catalogue / services
| Method | Path | Use |
|---|---|---|
| GET | `/api/catalog` | Services + categoryRecords + subcategories + category icon keys |
| GET | `/api/providers` | Roster / dispatch search (`serviceId,lat,lng,radiusKm`) / counts (`serviceIds`) / tier |
| GET | `/api/providers/me`, `/exists`, POST `/device-token` | Provider profile, existence check, push token |
| GET | `/api/coupons`, POST `/api/coupons/validate` | Applicable coupons + GST config / validate code |
| GET | `/api/ads` | Placement ads (customer-home, services, category) |
| GET | `/api/stats` | Public live stats |
| GET | `/api/service-areas` | Serviceability check by lat/lng |
| GET | `/api/geocode`, POST `/api/location` | Reverse geocode / save user location |
| GET | `/api/recommendations` | Recommendations |
| POST | `/api/assistant` | Chatbot replies |
| POST | `/api/ai/generate` | AI content generation |

### Bookings / tracking
| Method | Path | Use |
|---|---|---|
| GET/POST | `/api/bookings` | List (user/provider) / create booking |
| GET/PATCH | `/api/bookings/[id]` | Booking details (with `serverNow`) / status, OTP, payment method/reference, reschedule, cancel, withdraw notify |
| GET | `/api/bookings/[id]/stream` | SSE live updates |
| GET | `/api/bookings/[id]/payment-qr` | Dynamic UPI QR PNG for payable amount |
| POST | `/api/bookings/[id]/cart` | Add services to booking (OTP gate if running) |
| PATCH | `/api/bookings/[id]/additional-work` | Accept/reject extra work proposal (OTP) |
| GET | `/api/bookings/[id]/invoice` | Invoice PDF |
| POST | `/api/bookings/[id]/no-show` | No-show report |
| POST/GET | `/api/bookings/[id]/customer-location` | Customer location share |
| GET | `/api/booking-slots` | Available date/slot/provider counts |
| GET/POST | `/api/complaints` | Customer complaints list/create (3-day window enforced) |
| GET/POST | `/api/reviews` | Booking reviews (provider + service rating, edit once) |
| GET | `/api/notifications` | User/provider notifications |

### Users / addresses
| Method | Path | Use |
|---|---|---|
| GET | `/api/users/resolve` | Resolve user by phone |
| GET/PATCH | `/api/users/[id]` | User profile |
| GET/POST | `/api/users/[id]/addresses` | Address list/add |
| PATCH/DELETE | `/api/users/[id]/addresses/[addressId]` | Edit/delete address |
| POST | `/api/users/device-token` | Push device token |
| POST | `/api/users/[id]/unsuspend-request` | Suspended user appeal |

### Wallet / finance
| Method | Path | Use |
|---|---|---|
| GET/POST | `/api/wallets/[providerId]` | Wallet + txns (owner/admin) / admin recharge |
| GET/POST/PATCH | `/api/wallet-topups` | Provider top-up requests / admin approve |
| GET | `/api/admin/booking-payments` | Admin cash vs UPI totals, GST, commission, reports |
| GET/POST | `/api/admin/provider-payments` | Joining payments |
| GET | `/api/admin/gst-report` | GST report |

### Admin / uploads / misc
| Method | Path | Use |
|---|---|---|
| GET/POST/PATCH | `/api/admin/[section]` | Generic section data + actions |
| GET/POST | `/api/admin/data/[collection]`, PATCH/DELETE `/api/admin/data/[collection]/[id]` | Generic collection CRUD |
| GET | `/api/admin/overview`, `/logs`, `/notifications`, `/live-locations`, `/provider-details`, `/stats` | Dashboard widgets |
| GET/POST | `/api/admin/complaints`, GET evidence `/api/admin/complaints/[id]/evidence/[index]` | Complaints management |
| POST | `/api/admin/cancellation-requests` | Approve/reject cancellation |
| POST | `/api/admin/catalog/import`, `/bulk-delete` | Catalogue operations |
| POST | `/api/admin/uploads`; GET `/api/uploads/[id]`, POST `/api/uploads/[id]/link` | Image/doc upload + signed/private file views |
| POST | `/api/admin/providers/[id]/kyc` | KYC action |
| POST | `/api/admin/otp/send`, `/verify`, `/test-auth` | Admin test auth |
| GET/POST | `/api/admin/booking-test` | Dispatch test |
| GET | `/api/admin/postal-import` | Postal import |
| POST | `/api/cron/no-shows`, `/api/cron/scheduled-bookings` | Cron tasks |
| GET | `/api/health`, `/api/metrics` | Health/metrics |
| GET/POST/PATCH/DELETE | `/api/super-admin/overview`, `/admins`, `/admins/[id]`, `/service-areas`, `/service-areas/[id]`, `/customers/[id]/unsuspend` | Super admin |

---

## 11. Key Data Models (field labels for design)

### 11.1 ServiceItem
`id, name, category, tagline, description, includes[], excludes[], duration, price, premiumPrice, rating, unit, popular, icon, image, parent (root id), categoryId, subcategoryId, durationMinutes, deliveryMode (onsite | online)`

### 11.2 ProviderItem / ProviderProfile
`id, name, services[], lat, lng, city, rating, jobs, experience, verified, policeVerified, hourlyRate, reviewCount, distanceKm, profilePhoto, policeVerificationDoc, upiQrCode, upiId, reviews[] (author, rating, text), tier (regular/premium), availabilityStatus`.

### 11.3 User (SessionUser)
`id, phone, firstName, lastName, email, referralCode, photo, addresses[], language, notificationsEnabled, blocked/suspended flags`.

### 11.4 AddressItem
`id, label (Home/Work/Other), line1, line2, city, pincode, lat, lng, isDefault` → display one-line: line1, line2, city, pincode.

### 11.5 BookingItem (used by both apps + web)
Identity/stage: `id, userId, phone, serviceId, serviceName, providerId, providerName, providerServices[], address (AddressItem), deliveryMode, mode (instant|scheduled|recurring), date, slot, status`.

Money: `amount, subtotal, discount, taxableAmount, cgst, sgst, totalGst, grandTotal, commission, paymentMethod, paymentStatus, paymentReference, paymentReportedBy, paymentReportedAt, paymentVerifiedAt`.

Time/dispatch: `createdAt, offerExpiresAt, dispatchDeadlineAt, dispatchFailedAt, dispatchFailedMessage, dispatchRadiusKm, dispatchRingKm, dispatchNotifiedTotal, notifiedIds[], pingAt, acceptedAt, enrouteAt, arrivedAt, startedAt, completedAt, paidAt, etaMinutes`.

Live/OTP: `liveLat, liveLng, originPoint {lat,lng}, startOtp, startOtpExpiresAt, completeOtp, completeOtpExpiresAt, additionalWorkProposal {status, requestedBy, items[{name,quantity,unitPrice}], total, expiresAt}, additionalWorkOtp, providerProfile, serviceItems[] (invoice rows {id,name,serviceId,quantity,price}), notes`.

### 11.6 Wallet
- `WalletInfo { providerId, balance, minimum }`
- `WalletTxn { id, providerId, kind (commission|recharge|penalty), amount (+credit/−debit), balanceAfter, note, service, bookingId, paymentId, createdAt }`
- CSV columns: Date, Type, Description, Amount (INR), Balance after (INR).

### 11.7 Other
- Notification: `{ id, type, title, message, userId/providerId, bookingId, complaintId, platform, readAt, createdAt }`
- Complaint: `{ id, customer, customerId, customerPhone, provider, providerId, issue, booking, bookingId, status (Open/…), adminResponse, attachments[{name,mimeType,data,size}], replies[{by,message,createdAt}], createdAt, updatedAt }`
- Review: `{ bookingId, providerRating (1–5), serviceRating (1–5), text, editCount, createdAt }`
- Category/Subcategory records: `{ id, name, nameHi, icon, order, active, categoryId, categoryName }`
- Coupon: `{ code, name, discount/percent, minAmount, maxDiscount, category/service scope, active, expiresAt }`

---

## 12. Figma Handoff Guide

### 12.1 Recommended Figma file structure
1. **Cover & Tokens** — brand, product map, color styles, text styles, spacing/shadow styles.
2. **Components** — buttons, inputs, chips, cards, badges, navigation, dialogs, sheets.
3. **Customer App** — 390×844 frames (Android), light first + dark variants for main screens.
4. **Provider App** — 390×844 frames, green palette.
5. **Customer Website** — 1440 desktop + 390 mobile key pages.
6. **Provider Web Portal** — 1440 desktop.
7. **Admin Panel** — 1440 desktop (sidebar expanded + collapsed, tables, dialogs).
8. **Super Admin** — 1440 desktop.
9. **States & Flows** — booking state machine, payment flow, complaint window, add-on OTP flow, wallet export flow.

### 12.2 Must-have components and variants
- **Buttons:** primary (orange / green / blue variants), outlined, ghost/text, destructive red, disabled, loading, icon-only, full-width, small (36–40px), large (52–54px).
- **Inputs:** text, phone with +91 prefix, OTP (6 boxes/single large), multiline textarea, dropdown/select, search field, date/time picker trigger, error/success helper text, disabled.
- **Selection:** `ChoiceChip` (selected/unselected), `FilterChip`, tier cards (Regular/Premium), radio address card, time-slot chip, rating filter pill (selected gradient / unselected), star input (empty/filled/half), page dots.
- **Cards:** service card (grid + list), category card (with text-only counts), provider card, booking card, offer card, wallet balance card, transaction row, invoice card, info/stat tile, FAQ card, testimonial card, ad banner card, KYC/document row.
- **Badges/chips:** StatusChip (all 9 statuses), Verified/KYC pill, tier badge, complaint ID chip, offer/coupon chip, plan/test badge.
- **Navigation:** customer floating bottom nav (5 slots + center bot), provider bottom nav, website navbar (desktop + mobile drawer), admin sidebar (grouped, active, collapsed, mobile), admin topbar with bell dropdown, back headers.
- **Overlays:** bottom sheets (service detail, docs viewer, bot, add-services), full-screen job alert, dialogs (confirm, OTP display, success, error, language, pairing, help), toast/snackbar, map overlays (searching pill, radar marker, provider marker, attribution).
- **Tables/admin:** data table (header, row, status cell, actions menu, bulk select, pagination, empty state, skeleton), filter bar, tabs, metric card, chart card, map card.
- **Maps (OpenStreetMap):** searching map with radar pulse + provider initials markers + floating search pill; live tracking map with bike marker + red destination pin + ETA row; admin live locations map; dispatch map.
- **Empty/loading/error:** spinners, skeleton cards, empty-state illustrations/icons + message + retry button, offline banner, permission-denied location state.

### 12.3 Assets & icons
- Logo: `kaamdaar-logo-white.png` (white on dark/gradient tiles); website logo variants in `public/`.
- App icons: Material Rounded icons mapped by keyword in `iconFor()` (`screens/home.dart`) and `_catalogIconFor()` (`service_discovery.dart`): AC, plumbing, cleaning, electrical, paint, carpentry, appliance, pest, salon, garden, water, installation, etc.
- Admin icons: Lucide names in `src/lib/admin/sections.ts`; category icons selected in admin (stored on category record) and rendered on web/app via icon-key map.
- Category colors: app uses flame orange accent for all categories (`_catalogAccent`), navy active chips; provider app green.
- Fonts for design: Noto Sans (web), Roboto/Inter-like system sans (Flutter), Noto Devanagari for Hindi text, JetBrains Mono for OTP/codes.

### 12.4 Frame checklist (screens to design)
**Customer app (mobile):** Splash · Onboarding 1/2/3 · Login · OTP · Language selection · Complete profile (3-step) · Home (loading, loaded, empty search, active booking, ads, rating filter selected, dark mode) · Category browse · Service detail (Overview/Pricing/FAQ) · Service bottom sheet · Booking review (instant/scheduled, empty address, coupon applied, errors) · Add address dialog · Track: searching map + info · failed · scheduled · accepted · enroute (map) · arrived (start OTP dialog) · in_progress (timer + add-ons + additional work approval) · pending_confirm (completion OTP) · completed unpaid (cash/UPI QR) · completed paid (invoice + review) · complaint open/closed/submitted · Bookings (All/Upcoming/Completed) · Reviews · Notifications · Profile · Saved addresses · Address form · Bot chat + embedded booking flow.

**Provider app (mobile):** Splash · Login phone · Login OTP · Language · Registration · Dashboard (online/offline/busy, offers, active jobs, empty) · Incoming job alert screen · Job detail (accepted/enroute/arrived/in_progress/pending_confirm/completed) · Additional work quote dialog · Approval OTP dialog · Payment collection dialog · Cancel job dialog · Jobs (ongoing/completed) · Missed & Cancelled (filters, empty) · Wallet (Current Balance, Recent / Previous tabs, empty, export/share states) · Profile (UPI QR, docs, services) · Document viewer · Complaints & Reviews · Language/help/pairing/logout dialogs.

**Customer web (desktop + mobile):** Home · Services explorer (filters open, results, empty) · Service detail · Customize & nearby providers · Booking review · Direct provider booking flow (instant/scheduled/recurring) · Track page (all states + OTP modal + payment + invoice + complaint + review) · Login (phone/OTP/pair) · Dashboard (profile/addresses/bookings/reviews) · How it works · About · Cities · Help · Refer · Terms · Privacy · Delete account.

**Provider web:** Login · Portal dashboard · Incoming offer modal · Active job · Jobs list · Wallet + top-up · Profile/docs.

**Admin:** Login · Dashboard · Generic section table + create/edit form + CSV export · Booking payment checks (Cash vs UPI summary cards, commission, pending list) · Provider joining payments · Customer complaints (list, response) · Cancellation requests · Catalogue import · System logs · Live locations map · Booking test · Test login · Activity log · Postal import.

**Super Admin:** Login · Dashboard (queues, shortcuts, charts, recent bookings, audit) · Admins + permissions · Service areas.

### 12.5 Content samples for mockups
- Customer: “Hi there 👋”, service “AC Service – Basic”, price “₹499 onwards”, GST 5%, grand total “₹524”, booking “#bk_xxxx”.
- Provider: “Good morning, Ravi!”, wallet “Current Balance ₹1,250”, “Minimum balance ₹200 — 10% commission is debited after every paid job.”
- Booking status copy: see section 3.1 and `kStatusLabels` / `kStatusActivity` in customer `theme.dart` and `tracking.dart`.
- Searching copy: “Searching for nearby providers…”, “Time left 04:32”, “Radius 3 / 5 km”, “12 Notified”.
- Complaint closed copy: “Complaint window is closed. A complaint can be raised only within 3 days of service completion.”

---

## 13. Quick Source Index

| Screen / area | Source file |
|---|---|
| Customer app entry, theme, API, models | `apps/customer_app/lib/main.dart`, `core/theme.dart`, `core/api.dart`, `core/models.dart` |
| Customer auth (splash, onboarding, login, OTP, landing) | `apps/customer_app/lib/screens/auth.dart` |
| Customer setup / language | `screens/setup.dart`, `core/app_language.dart` |
| Customer home shell + home tab + bot + reviews | `screens/home.dart`, `widgets/kaamdaar_bot.dart`, `widgets/kaamdaar_mobile_booking_flow.dart` |
| Service catalog + category browse | `screens/service_discovery.dart` |
| Service detail + booking review | `screens/service.dart` |
| Live tracking | `screens/tracking.dart` |
| Bookings, notifications, profile/addresses | `screens/bookings.dart`, `screens/notifications.dart`, `screens/profile.dart` |
| Provider app entry/theme/API/models | `apps/provider_app/lib/main.dart`, `core/theme.dart`, `core/api.dart`, `core/models.dart` |
| Provider auth + registration | `apps/provider_app/lib/screens/auth.dart` |
| Provider shell + dashboard + jobs + missed + wallet + profile | `apps/provider_app/lib/screens/home.dart` |
| Provider job detail / alerts / feedback | `screens/job.dart`, `screens/job_alert.dart`, `screens/feedback.dart`, `core/job_alerts.dart` |
| Customer web home | `src/app/page.tsx`, `src/components/HomeView.tsx`, `Navbar.tsx`, `Footer.tsx`, `HeroSearch.tsx`, `LiveStats.tsx`, `ServiceCard.tsx` |
| Customer web services list/detail | `src/app/services/page.tsx`, `src/components/ServicesExplorer.tsx`, `ServicesHero.tsx`, `ServiceDetailHeader.tsx`, `ServiceTabs.tsx`, `BookingBox.tsx`, `RelatedServices.tsx` |
| Customer web customize/providers | `src/app/services/[slug]/providers/ProvidersPageClient.tsx` |
| Customer web direct booking | `src/app/book/[serviceId]/[providerId]/BookFlowClient.tsx` |
| Customer web tracking | `src/app/track/[bookingId]/TrackPageClient.tsx` |
| Customer web login/dashboard | `src/app/login/page.tsx`, `src/app/dashboard/page.tsx`, `ProfileDetails.tsx`, `AddressBook.tsx`, `MyBookings.tsx`, `ProfileMenu.tsx`, `BookingReviewPanel.tsx` |
| Static pages | `src/app/{about,cities,help,how-it-works,refer,terms,privacy,delete-account,kaamdaar}/page.tsx` + `AboutContent`, `AreasWeServe`, `HelpView`, `HowItWorksPage`, `LegalContent`, `InfoPage` |
| Provider web portal | `src/app/provider/page.tsx` |
| Admin login/dashboard/sections | `src/app/admin/login/page.tsx`, `src/app/admin/(panel)/page.tsx`, `[section]/page.tsx`, `src/components/admin/*`, `src/lib/admin/sections.ts`, `src/server/sections.ts` |
| Admin special pages | `src/app/admin/(panel)/{activity-log,cancellation-requests,catalog-import,system-logs,test-login,booking-test}/page.tsx`, `src/app/admin/live-locations/page.tsx`, `src/app/admin/postal-import/page.tsx` |
| Super admin | `src/app/super-admin/**`, `src/components/super-admin/**` |
| Backend rules | `src/lib/types.ts`, `src/lib/billing.ts`, `src/lib/dispatch.ts`, `src/lib/match.ts`, `src/server/wallet.ts`, `src/server/dispatch.ts`, `src/app/api/**` |

---

## 14. Build / Test Notes (for reference)

- Typecheck: `cd kaamdaar && npx tsc --noEmit`
- Web build: `npm run build` (do not run while dev server is serving; dev uses `.next`)
- Flutter analyze: `cd apps/customer_app && flutter analyze` and `cd apps/provider_app && flutter analyze`
- Release APKs: `flutter build apk --release --dart-define=API_BASE=http://<LAN-IP>:54137` and copy to `public/downloads/kaamdaar-customer.apk` / `kaamdaar-provider.apk`.
- Dev server: `node scripts/dev.mjs` (Next on 54138, LAN proxy 54137).
- Provider app build note: `android/gradle.properties` currently uses `-Xmx8G`; if Gradle crashes with out-of-memory on a low-RAM machine, temporarily lower it for the build and restore it after.

---

*Use this map to create the Figma file. Share the Figma link back with the exact frame names from the checklist above, and the matching screens can be updated in the apps and web.*
