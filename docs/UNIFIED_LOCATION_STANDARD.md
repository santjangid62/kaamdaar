# Kaamdaar Unified Location Standard

This document defines the location contract for every Kaamdaar client. All clients must use the same coordinate validation, accuracy threshold, reverse-geocoding endpoint, and server-side authorization rules.

## Canonical rules

- The device GPS/browser geolocation fix is the source of truth for a device's current position. Never replace it with a saved profile city, IP-derived city, postal centroid, or a previously selected address.
- A live device fix is accepted for operational location use only when reported horizontal accuracy is 100 metres or better. A less accurate fix must be shown as low accuracy and must not silently update dispatch coordinates.
- Preserve the raw latitude, longitude, reported accuracy, and capture timestamp.
- Resolve readable locality/address labels through the shared backend endpoint `GET /api/geocode?lat={latitude}&lng={longitude}`. The backend uses the postal-location dataset first and OpenStreetMap reverse geocoding as fallback. Clients must not call Nominatim directly.
- If reverse geocoding is unavailable, show a truthful coordinate fallback; never display a stale profile city as though it were the device's current location.
- Manual saved service addresses are separate from device GPS. A user may book at a saved address, but the UI must identify it as the selected service address, not as current GPS.
- GPS coordinates and human-readable address labels are separate values. Do not derive exact coordinates from a locality name, PIN code, or postal-office centroid.

## Client responsibilities

| Client | Location source and purpose |
| --- | --- |
| Customer Android/iOS app | Geolocator device fix; customer current location, nearby catalogue, and booking location sharing |
| Provider Android/iOS app | Geolocator device fix; provider dispatch point and live tracking |
| Customer web | Browser Geolocation API through `src/lib/geo.ts`; nearby discovery and booking |
| Provider web | Same `browserLocation()` helper; provider acceptance GPS point |
| Admin web | Shared web location context for the admin device; provider/customer live map reads authorized backend GPS records |
| Super Admin web | Shared web location context for the super-admin device; operational map/data access remains role-authorized |
| Super Admin app | Must use this same contract when a dedicated app client is added; no dedicated Super Admin mobile app source exists in this repository at the time this document was written |

## Shared backend interfaces

- `GET /api/geocode?lat=...&lng=...`: common reverse-geocoding and locality label.
- `POST /api/location`: authenticated account's current location update. Server resolves the signed-in identity and role; clients must not choose another user's account ID.
- `POST /api/bookings/{id}/customer-location`: booking-scoped customer live GPS sharing; server verifies booking ownership and trackable status.
- `GET /api/admin/live-locations`: admin-authorized provider and active-booking live location view. Never expose this data to unauthenticated or ordinary customer sessions.

## Implementation and QA checklist

- Keep the 100 m accuracy acceptance threshold consistent across native and web clients.
- Keep reverse-geocoding on the backend; do not make direct Nominatim calls from individual apps.
- Confirm provider profile city is never used as a live GPS fallback.
- Confirm permission denial, disabled GPS, timeout, and low-accuracy states are explicit and retryable.
- Confirm app/browser foreground resume refreshes the device fix without overwriting a manually selected service address.
- Test the same device from Murlipura, Jaipur across Customer app, Provider app, Customer web, Provider web, Admin web, and Super Admin web. Coordinates should match within the reported GPS accuracy; locality labels should come from the same backend endpoint.
- Test role access separately: customer can share only their own active booking point; provider can update only their own live point; admin/super-admin maps require their respective authenticated role.
- Do not create live bookings, send provider notifications, or trigger payment/wallet side effects as part of location QA without explicit authorization.
