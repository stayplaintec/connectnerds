# PROGRESS.md

## Phase 1: Foundation (complete, pending your review)

Done
- Next.js 14 App Router + TypeScript (strict) + Tailwind + shadcn-style primitives (Button, Card, Badge); design tokens with light/dark themes at `/design-system`.
- Supabase migrations `0001`-`0003`: profiles, user_roles, employer/freelancer/staff profiles, user_verifications, categories, freelancer_skills, cms_settings, integration_settings, audit_logs (append-only), idempotency_keys, rate_limit_events. RLS enabled on all tables.
- Signup trigger, role helper functions, protected-column guard trigger.
- Seed: original category taxonomy, commission, Bytes rules, limits, activation fee.
- API skeleton `/api/v1`: `health`, `app-config`, `categories`, `me`, `openapi.json` (3.1, generated from Zod). Envelope, error codes, cursor pagination, bearer auth, role-gated route wrapper.
- `scripts/bootstrap-admin.ts`, `.env.example`, `DECISIONS.md`, `docs/ORIGINALITY.md`.
- Tests: 17 passing (money, envelope/pagination, permissions, OpenAPI, migration safety). `tsc --noEmit` clean.

Verified in Phase 2: `next build` now succeeds (fonts are self-hosted) and all migrations run on a real Postgres engine (PGlite) in tests.

Credentials still needed
- Supabase project URL, anon key, service-role key; `APP_ENCRYPTION_MASTER_KEY`.
- Phase 3: Paystack test keys and confirmation of USD collection and per-country transfer support (D3). SMTP for verification emails.

Next: Phase 2 (public site, register/login, dashboards, profiles, avatars, jobs).

## Phase 2: Public site, auth, dashboards, profiles, jobs (complete, pending your review)

Done
- Migration `0004`: `jobs`, `job_skills`, full-text index, RLS, `guard_job_transitions` trigger, public `avatars` bucket (5 MB, JPG/PNG/WebP).
- Services in `src/lib/services`: jobs, freelancers, profiles, categories, settings. The Phase 1 `route()` wrapper gained `optional` auth; `authenticate()` now shares `loadPrincipal()` with server pages. Phase 1 endpoints are unchanged.
- API (15 paths in OpenAPI): `auth/register|login|refresh`, `users/profile` (GET/PATCH), `users/avatar`, `freelancers` and `freelancers/[id]`, `jobs` (GET/POST), `jobs/matched`, `jobs/[id]` (GET/PATCH), `employers/jobs`.
- Web: homepage (live categories, recent jobs, verified freelancers, fees from settings), `/jobs` and `/jobs/[id]` with search, filters, sort and paging, `/freelancers` and profiles, About, How it works, Pricing, Safety, FAQs, `/login`, `/register`, email-confirmation callback.
- Dashboards: employer (job list, publish/pause/close, drafts), freelancer (Matched and All feeds, profile completeness), profile editor with avatar upload, post and edit job forms. Middleware protects `/dashboard`.
- Tests: 51 passing (RLS and triggers on real Postgres, validators, upload sniffing, auth gating, job rules). `tsc` clean, `next build` clean, production-server smoke test passed (API envelopes, 401/422/404, redirects, security headers).

Not verified here
- Flows that need a live Supabase project: real sign-up emails, login cookies, storage upload, and the PostgREST embedded filters used by the freelancer list and job search. The SQL behind them is tested; the supabase-js calls are not. Run the checklist in README on your project before Phase 3.

Needs from you
- A Supabase project (URL, anon key, service-role key). In Supabase Auth: enable email confirmation and add `http://localhost:3000/auth/callback` and your production URL to Redirect URLs. Configure SMTP for production email.
- Phase 3: Paystack test keys, and the D3 verification of USD collection and per-country payouts.

### Phase 2 verification checkpoint
- Added ESLint (`next lint` clean). `tsc` clean. `next build` clean.
- Added full-stack tests on real Postgres + PostgREST and HTTP tests on the production build (see `docs/TESTING.md`). 89 tests pass.
- Bugs found and fixed: (1) Next.js cached database responses, serving stale public lists; (2) duplicate skills kept the last spelling instead of the first.
- Link crawl of all public pages: no broken links. Dashboards render per role; wrong role and anonymous users are redirected.
- Still not covered: real Supabase Auth (emails, confirmation, cookie refresh) and real Storage; browser-only behaviour (avatar canvas crop).

Next: Phase 3 (activation payment, verification video, Bytes ledger). Not started.


## Phase 3: Activation, verification, Bytes (complete, pending your review)

Done
- Migration `0005`: `payments`, `payment_events`, `financial_accounts`/`financial_transactions` (double-entry, append-only), `bytes_wallets`/`bytes_transactions` (append-only, no negatives, one free grant per user), `bytes_wallet_summary`, `exchange_rates`, `notifications`, private `verification-videos` bucket, atomic functions (service role only).
- Payments: provider interface + Paystack client, signed-webhook handling with API re-confirmation, idempotency and replay protection, mismatch/duplicate flagging, rate-limited checkout, local-currency quotes with cached rates, 24 h cache, 72 h fallback, sanity bounds.
- Verification: signed direct-to-storage upload, server-side duration/size/type inspection (WebM and MP4/MOV), consent, resubmission, 60-second audited video links.
- Review: staff queue and review screen, approve/reject/re-record/suspend/reinstate with notes, two-factor required, free Bytes on approval (employers and freelancers), audit trail.
- Pages: activation checkout, payment return (polls our database), Bytes wallet with history and purchase, verification recorder with upload fallback, `/staff/login`, `/staff/verifications`, `/staff/security` (2FA setup). Dashboard banners and nav updated.
- API (31 documented paths): rates, payments/quote, paystack/initialize|verify|webhook, bytes/wallet|transactions|purchase, verification/status|upload-url|submit, notifications, staff/verifications (list, detail, video-url, decision).
- Tools: `npm run staff:create`, `npm run payments:reconcile`.
- Tests: 172+ passing (unit, ledger and RLS on a database engine, full-stack on real Postgres/PostgREST, HTTP tests on the production build including 37 Phase 3 scenarios and real-database concurrency). `tsc`, lint and production build clean.

Bugs found and fixed during Phase 3 testing
- Checkout rejected the timestamp format the database returns (`+00:00`), which would have blocked local-currency payments.
- A Phase 1 policy let users insert verification rows themselves, bypassing the server's video checks (dropped).
- Duplicate activation payments could have broken the webhook; they are now flagged for refund without booking revenue.
- Checkout redirect URL is now validated.

Not verified here (needs your accounts, see `docs/STAGING_CHECKLIST.md`)
- A real Paystack test-mode payment and real webhook delivery (needs a public staging URL).
- Real Supabase Auth two-factor enrolment, real Storage, signed-URL expiry timing.
- Recording with a real camera on Chrome, Firefox, Safari, Android and iOS (the recorder code is type-checked and server-rendered, but not run in a browser here).
- Which currencies and channels your Paystack account supports (Decision D3).

Known limits
- Video and orphaned upload cleanup is Phase 8. Reconciliation is a manual command until Phase 8.
- Bell, live updates and email: Phase 6. Full admin/staff portals: Phase 7.
- Helper functions `has_role`/`is_admin` remain callable through the database API and reveal whether a known user ID holds a role. Low risk; to be moved to a private schema in the Phase 8 security audit.
- No Content-Security-Policy header yet (Phase 8).

Next: Phase 4 (proposals, invitations, contracts, milestones, messaging, reviews, disputes). Not started.


### Phase 3 quality-assurance pass
Method: review against the master spec, then testing with a real Chromium browser (fake camera), real Postgres/PostgREST, the production build and an accessibility checker.

Found and fixed
1. **USD payments could not start from the web page** (rate-changed check fired for every USD quote). Fixed with a regression test.
2. **Dashboard header overflowed on phones** (all dashboard pages at 360 px). Header now has a scrolling second row.
3. **Pricing page used invalid list markup** (WCAG failure). Fixed.
4. **Idempotency keys** were missing on checkout endpoints (spec C18). Added.
5. **`app-config` reported a hard-coded currency list.** It now reports the currencies actually enabled.
6. **Request bodies had no size cap.** Added limits (see P3-15).
7. Test-stack gaps (not app bugs): the storage stand-in now understands multipart uploads and CORS.

Verified in a real browser
- Real Chrome MediaRecorder output (a WebM with no duration header) is accepted by the server's duration check; recording auto-stops at 20 s and is accepted (19.0-20.5 s).
- Camera permission, consent gate, upload fallback with a 30 s file (clear server message), reviewer playing the video and approving, user then verified with 10 Bytes and listed in the directory.
- Checkout double-click creates one payment; "confirming" page updates when the webhook arrives; local redirect proves nothing.
- 17 pages at phone (360), tablet (768) and desktop (1280): no horizontal scrolling, no script errors.
- Automated WCAG 2.0/2.1 A and AA checks on 9 key pages at phone and desktop: no violations. (Automated checks find about a third of accessibility problems; a manual screen-reader pass is still recommended.)

Security checks
- No server secrets in the shipped browser bundles (only the public anon key, by design). Security headers present, no `x-powered-by`, no stack traces in errors, no CORS on the API, staff routes protected, webhook rejects GET (405).
- `npm audit`: see P3-17 (framework upgrade recommended).

Test totals: unit and ledger/RLS tests (default `npm test`), 17 full-stack, 20 HTTP, 42 Phase 3 HTTP, 12 real-browser tests. See `docs/TESTING.md`.

Still incomplete or needing your accounts (unchanged): live Paystack test payment and webhook delivery, real Supabase two-factor enrolment and Storage, Paystack currency/channel answers, retention sign-off, and the framework upgrade decision (P3-17).
Known limits to plan for: on Vercel, request bodies are capped at 4.5 MB by the platform, so the avatar API cannot accept a full 5 MB file (the web app resizes photos to about 50 KB first; mobile apps should resize too or use signed uploads). Resumable video upload (spec C15b) is not implemented; it arrives with the Phase 4 media pipeline.
