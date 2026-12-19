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
