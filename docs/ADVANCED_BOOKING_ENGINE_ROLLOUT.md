# Advanced Booking Engine — implementation status and rollout plan

This plan follows the Kaamdaar Advanced Booking Engine Technical Handbook (December 2026).

## Existing implementation verified in the repository

- Booking creation is server-authoritative and derives customer identity from Firebase.
- Jaipur coverage is checked before dispatch.
- Provider matching uses Haversine distance and a 3–5 km policy in the current matching helpers.
- Dispatch filters verified, online/available, not-busy providers, fresh GPS, service skill and minimum wallet balance.
- Offers are stored on the booking and delivered through FCM where available; provider inbox polling remains the source of truth.
- Booking acceptance uses a MongoDB compare-and-set for the booking and a provider active-booking lock.
- Scheduled bookings have a separate assignment worker.
- Booking events are persisted for operational audit.

## Changes implemented in this branch

- Align every non-empty progressive ring, including the final 5 km ring, to the server-authoritative 40-second provider response policy.
- Keep the five-minute overall search deadline as the hard cap for the full search.
- Add H3 resolution 8 cell generation and persist the derived cell on provider registration and GPS updates; latitude/longitude remain authoritative.
- Discover candidates through the MongoDB H3 cell index with `gridDisk(cell, 1)`, expand to `k=2` when fewer than three service-matching candidates are found, deduplicate provider IDs, and apply exact Haversine distance filtering at 5 km. Legacy providers without H3 fields remain discoverable until the backfill is run.
- Add a resumable, additive backfill script (`npm run db:backfill-provider-h3`) that defaults to dry-run; `--apply` writes only `h3Cell` / `h3Resolution` in batches of 200 and creates a sparse H3-cell index. It never rewrites coordinates or deletes records. After validating that every eligible provider has a resolution-8 cell, set `H3_LEGACY_FALLBACK=false` to switch MongoDB candidate reads to the indexed-cell-only query.
- Add optional GeoJSON service-area management (`GET/POST/PATCH /api/admin/service-areas`) with authenticated Admin access, Polygon validation, a MongoDB 2dsphere index and boundary-aware file-store fallback. Booking and nearby-provider visibility enforce polygons only when `SERVICE_AREA_POLYGONS_ENABLED=true`; no sample/guessed Jaipur polygons are activated.
- Add OSRM Table ETA matrix for up to 50 H3/Haversine candidates and rank with the handbook illustrative 40% ETA, 25% distance, 20% quality, 15% availability score. If OSRM is not configured or fails, the existing deterministic ETA estimate is used.
- Persist immutable catalogue-price snapshots; dynamic demand adjustments remain zero/not activated pending approved pricing policy.
- Persist booking-origin H3 cells, actual provider travel minutes and ETA residuals. Add authenticated Admin dispatch analytics (`GET /api/admin/dispatch-analytics`) with a 24-hour booking funnel, offer timeout/failure counts, ETA MAE and H3 demand/supply by cell.

## Gaps to close before calling the engine production-ready

1. **H3 database indexing:** H3 cell generation and adaptive K-ring candidate discovery are now in this branch. A resumable backfill and sparse H3-cell index command are included; run its dry-run, review counts, then explicitly run with `--apply` against the intended database. Benchmark the indexed query path before large-scale rollout. K is a grid step, not kilometres.
2. **Service-area polygons:** add an additive GeoJSON service-area collection and 2dsphere index. Start with read-only validation/reporting; activate polygon enforcement only after real Jaipur coverage polygons are approved. Do not invent a rectangular service boundary.
3. **Routing and ETA:** a bounded OSRM Route adapter now supplies road ETA on provider acceptance when `OSRM_BASE_URL` is configured; a 2.5-second timeout and the existing distance-based estimate are the fallback. OSRM Table batching, optional Google Routes traffic-aware fallback, caching and ETA calibration remain to be implemented. Never treat straight-line distance as road ETA.
4. **Dispatch scoring:** centralize hard eligibility filters and normalized weighted score (handbook's initial illustrative weights: ETA 0.40, distance 0.25, quality 0.20, availability 0.15). Tune only with observed outcomes.
6. **Atomic assignment:** verify booking claim + provider reservation failure compensation under concurrent accepts and concurrent bookings. A provider must never hold two active jobs.
7. **Offer lifecycle:** enforce server-side 40-second expiry, idempotent accept/reject, timeout/rematch and durable dispatch event audit across web and both Flutter apps.
8. **Shared contract:** all clients must use the same API state machine; client countdowns are display-only and must refresh authoritative state.
9. **Scheduled bookings:** test provider availability windows and assignment time independently from instant dispatch.
10. **Optimization later:** temporal batching (2–5 second tuning window), Hungarian/min-cost-flow matching, approved surge pricing and ML ETA remain gated. The handbook recommends adding batching/matching only after concurrent conflicts are measurable; surge multipliers are illustrative, not approved policy; DeepETA requires clean labelled actual-travel data.

## Required release gates

- Customer inside/outside approved service polygon.
- K=1 then K=2 candidate expansion and boundary-cell coverage.
- 5 km provider travel-radius rejection.
- Busy/offline/stale-GPS/underfunded/wrong-skill provider exclusion.
- Offer expires at 40 seconds according to server timestamp.
- Two providers accepting one booking: exactly one wins.
- One provider targeted by two simultaneous bookings: at most one reservation succeeds.
- Duplicate accept/reject and timeout events are idempotent.
- FCM unavailable: polling still exposes the authoritative offer state.
- Routing timeout/failure has a defined fallback.
- Web, customer app, provider app, admin and super-admin observe the same booking state.
- Production migration dry-run and before/after counts; no destructive collection reset.
- Approved service polygons loaded and validated before enabling `SERVICE_AREA_POLYGONS_ENABLED`.
- OSRM Table latency/cost and weighted ranking quality benchmarked against observed assignment/arrival outcomes.

## Database safety

No production data migration is performed automatically by this branch. The H3 backfill is opt-in (`--apply`), idempotent, dry-run by default and limited to derived H3 fields. Run it only after confirming the target database name and taking a backup. GeoJSON service areas must be added through versioned migrations with dry-run output, bounded batches and rollback/disable switches. Existing bookings, providers, customers, wallets and payment records must remain untouched.
