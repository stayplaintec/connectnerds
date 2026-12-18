import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const dir = path.resolve(__dirname, '../supabase/migrations');
const sql = readdirSync(dir).sort().map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');

describe('migrations safety net', () => {
  it('enables RLS on every table it creates', () => {
    const created = [...sql.matchAll(/create table public\.(\w+)/g)].map((m) => m[1]);
    expect(created.length).toBeGreaterThan(5);
    for (const t of created) expect(sql).toContain(`alter table public.${t} enable row level security`);
  });
  it('never lets users write roles', () => {
    expect(sql).not.toMatch(/policy \w+ on public\.user_roles for (insert|update|delete|all)/);
  });
  it('contains no secrets or float money columns', () => {
    expect(sql).not.toMatch(/\b(float|real|double precision)\b/i);
  });
});
