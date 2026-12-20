# Testing

| Command | What it runs | Needs |
|---|---|---|
| `npm run typecheck` | `tsc --noEmit` | nothing |
| `npm run lint` | `next lint` | nothing |
| `npm test` | unit tests plus the migration/RLS suite on an in-process Postgres (PGlite) | nothing |
| `IT_PGREST=1 npm test` | adds `tests/integration/stack.test.ts`: the real service layer and RLS over real Postgres + PostgREST | local Postgres + PostgREST (below) |
| `IT_HTTP=1 npm test` | adds `tests/integration/http.test.ts`: the production build over HTTP (Bearer API, role gates, validation, server-rendered dashboards, link crawl) | the stack above and `next start` |

## Local integration stack
1. Postgres with the shim in `tests/db/harness.ts` (auth schema, `auth.uid()`, roles) and all `supabase/migrations/*.sql` plus `seed.sql` applied. `create extension` lines may be skipped if pgcrypto/citext are not installed (nothing uses them).
2. PostgREST (`db-schemas=public`, `db-anon-role=anon`, a shared `jwt-secret`, `db-channel-enabled=false`) behind a proxy that strips `/rest/v1`.
3. A stand-in for `GET /auth/v1/user` that validates the HS256 JWT, and for `/storage/v1/*`.
4. `NEXT_PUBLIC_SUPABASE_URL` points at the proxy; service and anon keys are JWTs signed with the shared secret.

## What these tests do NOT cover
- Real Supabase Auth (GoTrue): sign-up emails, confirmation links, cookie refresh, password rules.
- Real Supabase Storage: the avatar upload path is validated, but the object store is a stand-in.
- Browser behaviour (forms, avatar cropping in canvas). Covered only by type checks and by rendering the pages on the server.
Run the manual checklist in `README.md` against your Supabase project to cover these.

## Phase 3 additions
- `IT_HTTP=1 npm test` also runs `tests/integration/phase3.test.ts` (37 scenarios: payments, webhooks, currency, video, review, Bytes, concurrency, database-API abuse, pages).
- `tests/db/payments.test.ts` covers the ledger, payment and review functions on the in-process database.
- `tests/video-duration.test.ts` runs the duration parser on real encoder output in `tests/fixtures/video` (generated with ffmpeg: a MediaRecorder-style WebM with no duration header, normal and fragmented MP4, and over-length files).
- The local stack adds stand-ins for Paystack (`/paystack/*`), the exchange-rate provider (`/fx/latest`) and Storage (signed upload/download on disk). The real Paystack client code runs against the stand-in. The stand-ins prove OUR logic, not Paystack's or Supabase's behaviour: use `docs/STAGING_CHECKLIST.md` for that.
- The integration suites share one database and reset it at start; they run one file at a time (`fileParallelism: false`).

## Real-browser suite (Phase 3 QA)
`npm run test:browser` (needs the local stack and `next start`; set `IT_BROWSER=1`). Runs real Chromium with a fake camera via `playwright-core`:
- responsive matrix (phone 360, tablet 768, desktop 1280) with overflow and script-error checks, screenshots to `/tmp/screens`;
- axe-core WCAG 2.0/2.1 A and AA checks on key pages;
- registration and job forms, checkout double-click, payment-return polling, real camera recording (manual stop and 20 s auto-stop), upload fallback, reviewer approval flow, wallet and directory.
It uses `@sparticuz/chromium` by default (works in restricted environments). On a normal machine you can set `PW_CHROMIUM_PATH` to a local Chrome. The suite takes about 5 minutes. Sign-up emails, password login and two-factor enrolment need real Supabase Auth and are covered by `docs/STAGING_CHECKLIST.md`.
