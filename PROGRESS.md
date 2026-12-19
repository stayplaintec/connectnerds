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
