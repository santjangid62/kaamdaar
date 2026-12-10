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

## Phase 1 change in this branch

- Align the backend progressive-ring offer window with the documented 40-second provider response policy.
- Keep the five-minute overall search deadline unchanged.
- Keep the current ring-based fallback behavior and existing booking data shape.

## Gaps to close before calling the engine production-ready

1. **H3 indexing:** add a pinned `h3-js` dependency and persist a derived provider cell (resolution 8 initial candidate) on provider location updates. Backfill must be additive and resumable; never rewrite provider coordinates.
2. **K-ring discovery:** use `gridDisk(cell, 1)`, expand to `k=2` when eligible supply is insufficient, deduplicate IDs, then apply exact Haversine and policy radius checks. K is a grid step, not kilometres.
3. **Service-area polygons:** add an additive GeoJSON service-area collection and 2dsphere index. Start with read-only validation/reporting; activate polygon enforcement only after real Jaipur coverage polygons are approved. Do not invent a rectangular service boundary.
4. **Routing and ETA:** add a routing adapter (OSRM Table baseline; optional Google Routes traffic-aware fallback), bounded timeouts, cache and graceful failure. Never treat straight-line distance as road ETA.
5. **Dispatch scoring:** centralize hard eligibility filters and normalized weighted score (handbook's initial illustrative weights: ETA 0.40, distance 0.25, quality 0.20, availability 0.15). Tune only with observed outcomes.
6. **Atomic assignment:** verify booking claim + provider reservation failure compensation under concurrent accepts and concurrent bookings. A provider must never hold two active jobs.
7. **Offer lifecycle:** enforce server-side 40-second expiry, idempotent accept/reject, timeout/rematch and durable dispatch event audit across web and both Flutter apps.
8. **Shared contract:** all clients must use the same API state machine; client countdowns are display-only and must refresh authoritative state.
9. **Scheduled bookings:** test provider availability windows and assignment time independently from instant dispatch.
10. **Optimization later:** temporal batching, Hungarian/min-cost-flow matching, surge pricing and ML ETA are later phases, not prerequisites for the deterministic baseline.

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

## Database safety

No production data migration is performed by this branch. H3 cells and GeoJSON service areas must be added through versioned, idempotent migrations with dry-run output, bounded batches and rollback/disable switches. Existing bookings, providers, customers, wallets and payment records must remain untouched.
