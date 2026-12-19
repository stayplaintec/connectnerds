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
