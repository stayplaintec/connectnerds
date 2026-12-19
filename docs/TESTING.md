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
