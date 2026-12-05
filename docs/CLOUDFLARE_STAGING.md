# Kaamdaar Cloudflare Staging

This is a separate staging target. It does not replace Vercel, change the production domain, or authorize production database access.

## Safety boundaries

- Worker name: `kaamdaar-staging`
- A dedicated staging MongoDB database (for example `kaamdaar_staging`) is mandatory; never point the Worker at the Production `kaamdaar` database.
- The JSON file store is not a persistent Worker database. Do not deploy staging without `MONGODB_URI` and `MONGODB_DB` set to the isolated staging database.
- Cloudflare supports the MongoDB Node driver with Node.js compatibility, but direct connections incur connection setup overhead; Cloudflare recommends a Durable Object for persistent MongoDB connections when traffic justifies it. Hyperdrive does not support MongoDB.
- Configure Cloudflare secrets and variables separately from Vercel.
- Do not copy production payment credentials or production database URI into staging.
- Do not change DNS or Vercel project settings as part of staging setup.
- Deploy only from the `infra/cloudflare-staging-bootstrap` branch until compatibility and QA are approved.

## Local validation

1. Install dependencies with `npm ci`.
2. Configure a local, non-production `.env.local` with a dedicated staging/test database and test Firebase configuration.
3. Run `npm run cf:preview` to build and run the Worker locally.
4. Do not run `npm run cf:deploy` until Cloudflare account access, staging secrets, and database isolation are verified.

## Cloudflare account setup still required

- Connect the repository to Cloudflare Workers Builds or authenticate Wrangler.
- Add staging-only runtime secrets/variables in the Cloudflare Worker settings.
- Add the same safe public Firebase test configuration at build time if required by client bundles.
- Verify the staging MongoDB user is restricted to the staging database.
- Keep payment gateways in dummy/test mode.

## Runtime compatibility gates

Before calling staging ready, validate MongoDB connectivity and pooling, Firebase Admin token verification, FCM behavior, file upload/storage, scheduled jobs/cron, route handlers, server actions, and the health endpoint under the Workers runtime.

## Deployment commands

- `npm run cf:preview`: build and preview locally in the Workers runtime.
- `npm run cf:deploy`: explicit deployment to the isolated `kaamdaar-staging` Worker. This command is not run automatically by this documentation change.
