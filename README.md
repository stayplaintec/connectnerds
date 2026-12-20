# ConnectNerds

African-first, fixed-price (USD) freelance marketplace. Next.js + Supabase.

## Setup
1. `cp .env.example .env.local` and fill in Supabase values.
2. `supabase start && supabase db reset` (applies `supabase/migrations` and `seed.sql`).
3. `npm install && npm run dev`.
4. Create the first admin: `ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:bootstrap`.

## Scripts
`npm test`, `npm run typecheck`, `npm run openapi:generate` (writes `docs/openapi.json`).

## API
Base `/api/v1`, Bearer Supabase JWT. Spec at `/api/v1/openapi.json`.
Responses: `{ "data": ..., "meta": ... }` or `{ "error": { "code", "message", "details" } }`.

See `DECISIONS.md` and `PROGRESS.md`.

## Manual check against your Supabase project (before Phase 3)
1. Register an employer and a freelancer (the freelancer in an African country). Confirm the emails.
2. Sign in, upload a photo, fill in the profile (freelancer: title, bio, skills).
3. Employer: save a job as a draft, then try Publish. Expect a "must be verified" message.
4. `TARGET_EMAIL=employer@example.com npm run admin:approve`, then publish. The job appears on `/jobs` and the homepage.
5. Approve the freelancer the same way. They appear on `/freelancers`; their Matched feed shows jobs sharing a skill.

## Phase 3 setup (payments, verification, Bytes)
1. Supabase Auth: enable Multi-factor (TOTP). Staff must enrol an authenticator app at `/staff/security`.
2. Set `PAYSTACK_SECRET_KEY` (test key first). In the Paystack dashboard set the webhook URL to `https://<your-domain>/api/v1/paystack/webhook`.
3. Create reviewers: `STAFF_EMAIL=... STAFF_PASSWORD=... STAFF_PERMISSIONS=review_verification npm run staff:create`.
4. Only USD is enabled for payment until Paystack confirms local currencies (see `docs/STAGING_CHECKLIST.md`).
5. Recover a missed webhook: `PAYMENT_REFERENCE=cn_act_... npm run payments:reconcile`.
