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
