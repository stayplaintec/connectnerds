# DECISIONS.md

Format: ID, decision, status. "Confirmed" means adopted exactly as written in Master Prompt v2, Part B.

| ID | Decision | Status |
|---|---|---|
| D1 | Next.js (App Router, TS) on Vercel or any Node host + Supabase. Cron via Vercel Cron or `pg_cron`/Edge Functions with a secret header and DB lock. No shared hosting. | Confirmed |
| D2 | Supabase URL/keys and the encryption master key are env-only. Admin "API Configuration Centre" manages third-party keys only (Paystack, OpenAI, Gemini, FX, SMTP), AES-256-GCM at rest. | Confirmed. `integration_settings` table created now; UI in Phase 7. |
| D3 | No "escrow" wording; label as "Funded". Paystack currency/channel support to be verified; payments behind a `PaymentProvider` interface. | Confirmed. **Blocker for Phase 3:** need Paystack account verification of USD collection and GHS/NGN/KES/ZAR/UGX/RWF transfers. |
| D4 | 10 free Bytes once per approved user; 50 Bytes = $10; 1 Byte = 2 invitation credits. | Confirmed. Seeded in `cms_settings.bytes_rules`; ledger in Phase 3. |
| D5 | Verification media private, signed URLs, consent, retention policy, anonymize on deletion. | Confirmed. `user_verifications` has `consent_given_at` and `retention_delete_after`. |
| D6 | Server-side media duration/size/type checks. | Confirmed. DB check enforces `video_duration_ms <= 20000`; worker check in Phase 3. |
| D7 | Disputes, refunds, reviews, 2FA, KYC-lite, receipts, reporting, lockout/rate limiting added. | Confirmed. Scheduled across Phases 4-8. |

## Phase 1 implementation decisions (mine, recorded per Rule 9)

- **P1-1. Auth model.** Bearer-JWT only. `authenticate()` validates the token through Supabase Auth and loads roles/permissions from the DB on every request. No cookie-only endpoints, so mobile clients work unchanged.
- **P1-2. Signup trigger.** `handle_new_user` creates profile + role only when `account_type` is `employer` or `freelancer`. Any other value creates nothing, so a user can never self-assign `staff`/`admin`. Admin is created only by `scripts/bootstrap-admin.ts`.
- **P1-3. Protected columns.** Trigger `guard_profile_protected_columns` blocks users changing verification status, account status, type, payment/verified timestamps. This holds even if an RLS policy is later loosened.
- **P1-4. Roles table is write-protected.** `user_roles` has select-only policies; writes use the service role.
- **P1-5. Money.** Integer cents in code (`src/lib/money.ts`); commission in basis points. A test forbids float columns in migrations.
- **P1-6. Fonts.** Bricolage Grotesque (display) and Public Sans (body) via `next/font`, to keep the identity distinct from generic SaaS defaults.
- **P1-7. Local currencies.** `supported_currencies` returns only `USD` until D3 verification enables others.
- **P1-8. Deferred.** Rate limiting and lockout middleware (tables exist) land in Phase 8; admin 2FA enforcement in Phase 7. Both are tracked in `PROGRESS.md`.

## Phase 2 implementation decisions

- **P2-1. Web is an API client.** Pages read data through the same service layer the API uses (no HTTP self-calls); browser forms call `/api/v1` with the Supabase access token as a Bearer header. Login uses Supabase directly in the browser (cookie session for page rendering); `/api/v1/auth/login` and `/refresh` exist for mobile clients.
- **P2-2. Verification gates publishing.** Employers can save drafts any time but cannot publish until `verification_status = approved`. Enforced three times: API service, DB trigger `guard_job_transitions`, and tests. Public freelancer listings show only approved, active freelancers. Until Phase 3 ships the verification queue, `npm run admin:approve` (service role, audited) approves a user for testing. There is deliberately no bypass flag.
- **P2-3. Public data minimisation.** Public job pages show employer country and a verified flag only, never the name. Public freelancer pages show name, photo, title, country, timezone, skills and bio only.
- **P2-4. Avatars.** Public-read bucket, writes only through `POST /users/avatar` after size and magic-byte checks (client MIME and file name are ignored). The browser centre-crops to 512px square and the UI shows it as a circle. The old file is removed after a successful swap.
- **P2-5. Search.** Postgres full-text (`tsvector` generated column + GIN) for jobs; ILIKE for freelancer title and bio. Cursors are opaque (offset inside). Keyset pagination can replace this behind the same contract if lists grow large.
- **P2-6. Registration rules.** Freelancers must be in an African country; employers may be anywhere (starter list in `lib/countries.ts`). Registration returns the same response whether or not the email exists.
- **P2-7. Fonts self-hosted** via `@fontsource-variable` and `next/font/local`, so builds work offline and no visitor data goes to Google.
- **P2-8. Static pages in code for now.** About, How it works, Safety, FAQs live in `lib/content.ts`; pricing reads `cms_settings`. All move to the CMS in Phase 7. Terms, Privacy, Refund and Community pages are intentionally not written yet; they need counsel review (Phase 9).
- **P2-9. Testing real SQL.** Migrations and RLS are tested against an in-process Postgres (PGlite) with a small Supabase shim, so policy and trigger regressions fail tests without a live project.
- **P2-10. Deferred from Phase 2 scope.** Job attachments (need the media pipeline, Phase 4); portfolio, education and badges on profiles (Phase 4-5); extra rate limiting on auth endpoints beyond Supabase Auth's own limits (Phase 8); top-5 freelancer recommendations after publishing (Phase 4, with invitations).
- **P2-11. No fetch caching for database calls.** Verification found that Next.js cached PostgREST responses, so the public freelancer list stayed empty after an approval. All Supabase clients now send `cache: "no-store"`; `tests/no-store.test.ts` and the HTTP suite guard it.
- **P2-12. Another employer's job returns 404, not 403**, so job IDs cannot be probed. Moderation statuses cannot be set through the API (422).
- **P2-13. Skill de-duplication keeps the first spelling** the user typed (`lib/skills.ts`).

## Phase 3 implementation decisions

Plan approved by the owner with all eight recommendations (items 1-8 of the Phase 3 plan).

- **P3-1. One free-grant type.** `FREE_SIGNUP_GRANT` for employers and freelancers (the spec said both this and `FREE_EMPLOYER_GRANT`). Uniqueness is a database index, so it holds even if application code is wrong.
- **P3-2. Minimal double-entry money ledger now.** `financial_accounts` + append-only `financial_transactions`; every group must balance at commit. Activation and Bytes purchases book `paystack_clearing` debit / revenue credit in USD cents. Phase 5 extends it (milestones, payouts, FX difference).
- **P3-3. Webhook is the only thing that activates a payment.** Order: HMAC SHA-512 on the raw body, idempotency by event id, then an independent Paystack API check of status, amount and currency. The body's own amount is never used. `/paystack/verify/:reference` only reports our database status. A missed webhook is fixed with `npm run payments:reconcile` (Phase 8 automates it).
- **P3-4. Atomic money functions.** `complete_payment`, `apply_bytes_transaction`, `submit_verification`, `review_verification` are Postgres functions (one transaction, row locks, idempotency keys), executable only by the service role. Browsers cannot call them through the database API (tested).
- **P3-5. Amounts and rates.** USD cents are the truth; local amounts are integer minor units computed with exact arithmetic. Rates cached 24 h; on provider failure the last valid rate is used for up to 72 h and flagged; beyond that payment is blocked. A new rate must be inside per-currency bounds and within 30% of the last valid one. If the rate changed between quote and checkout, the user is shown the new amount first (409).
- **P3-6. Currencies are opt-in.** `cms_settings.payment_currencies.charge_currencies` ships as `["USD"]`. A local currency is enabled only after Paystack confirms collection support (Decision D3). UGX/RWF additionally need an explicit `minor_exponent` before they can be used.
- **P3-7. Checkout is redirect-based.** No Paystack public key is needed. The returned checkout URL must be HTTPS on paystack.com.
- **P3-8. Video checks.** Browser timer is a UX aid. The server downloads the uploaded object and measures the real length from WebM block timestamps or MP4 sample tables/fragments, so a missing or lying header cannot hide a longer video. Limits: 3-20 s (20.5 s tolerance for encoder rounding), 25 MB, WebM/MP4/MOV only. Anything invalid is deleted immediately. Users cannot insert verification rows themselves (a Phase 1 policy that allowed it was dropped).
- **P3-9. Retention.** Videos are marked for deletion 90 days after approval and 30 days after rejection or resubmission request (`retention_delete_after`). Automatic deletion is a Phase 8 job; until then it is not automated. Please confirm the periods with your legal adviser.
- **P3-10. Reviewer security.** Reviewing requires staff/admin role, the specific permission, and a second factor (Supabase TOTP, token `aal2`). Video links last 60 seconds and every view is audited. Reviewers cannot review their own submission.
- **P3-11. Notifications.** Events are stored in `notifications` and shown as dashboard updates. Bell, live updates and email are Phase 6.
- **P3-12. Changed from the plan:** the plan mentioned a mock payment provider; instead the real Paystack client is tested against a stand-in Paystack server, so no mock code ships in production.
- **P3-13. Dev tool hardened.** `admin:approve` now refuses to run unless `ALLOW_MANUAL_APPROVE=yes` and not in production. Remove before launch (Phase 9 checklist).
- **P3-14. Idempotency keys on checkout.** `POST /paystack/initialize` and `/bytes/purchase` accept an `Idempotency-Key` header. Same key and request returns the same checkout (HTTP 200, `Idempotent-Replayed: true`); same key with a different request is refused; a failed attempt releases the key. The web page sends one key per payment attempt, so a double click creates one payment.
- **P3-15. Request size limits.** JSON bodies are capped at 256 KB, webhooks at 1 MB and avatar uploads at 6 MB, enforced while reading (also for chunked bodies) so an oversized body cannot exhaust memory. This also limits the cost of the Zod oversized-array advisory.
- **P3-16. USD checkout never compares a rate timestamp.** Found by real-browser testing: USD quotes carry "now" as their timestamp, so the "rate changed" safeguard rejected every USD payment from the web page. The safeguard now applies to foreign currencies only.
- **P3-17. Known dependency advisories (decision needed).** `npm audit` reports Next.js 14.2.35 (critical, fixed only in Next 16), Zod and PostCSS (high). Assessment: the image-optimizer and rewrites advisories do not apply (neither feature is used); PostCSS only processes our own CSS at build time; the Next request-deserialization DoS and Zod memory advisories affect availability, and are mitigated by P3-15 but not removed. The proper fix is a framework upgrade (Next 15/16, React 19, Zod 4), which changes how request parameters and cookies work across the app. Recommended as its own task before launch (Phase 8 security audit at the latest).
