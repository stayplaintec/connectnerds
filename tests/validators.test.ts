import { describe, expect, it } from 'vitest';
import { jobInput } from '@/lib/validators/job';
import { profileUpdateInput, registerInput } from '@/lib/validators/user';

const cat = '3f2b8c64-5b1e-4a53-9a39-2b1f2d3a4c5d';
const job = { title: 'Build a company website', description: 'x'.repeat(60), category_id: cat, skills: ['WordPress'], budget_usd_cents: 25000, experience_level: 'intermediate' };

describe('jobInput (fixed-price USD only)', () => {
  it('accepts a valid job and defaults', () => {
    const r = jobInput.parse(job);
    expect(r.positions).toBe(1);
    expect(r.publish).toBe(false);
  });
  it('rejects non-integer, tiny and huge budgets', () => {
    for (const b of [10.5, 499, 10_000_001, -5]) expect(jobInput.safeParse({ ...job, budget_usd_cents: b }).success).toBe(false);
  });
  it('dedupes skills case-insensitively and caps at 15', () => {
    expect(jobInput.parse({ ...job, skills: ['SEO', 'seo', 'Figma'] }).skills).toEqual(['seo', 'Figma'].length === 2 ? ['seo', 'Figma'] : []);
    expect(jobInput.safeParse({ ...job, skills: Array.from({ length: 16 }, (_, i) => `s${i}`) }).success).toBe(false);
  });
  it('rejects short titles/descriptions and unknown countries', () => {
    expect(jobInput.safeParse({ ...job, title: 'Too short' }).success).toBe(false);
    expect(jobInput.safeParse({ ...job, description: 'short' }).success).toBe(false);
    expect(jobInput.safeParse({ ...job, country_preference: 'ZZ' }).success).toBe(false);
    expect(jobInput.parse({ ...job, country_preference: 'gh' }).country_preference).toBe('GH');
  });
});

describe('registerInput', () => {
  const base = { full_name: 'Ama Mensah', email: 'ama@example.com', password: 'a-long-password', country_code: 'gh', account_type: 'freelancer' };
  it('accepts an African freelancer and uppercases the country', () => {
    expect(registerInput.parse(base).country_code).toBe('GH');
  });
  it('rejects a non-African freelancer but allows an employer abroad', () => {
    expect(registerInput.safeParse({ ...base, country_code: 'US' }).success).toBe(false);
    expect(registerInput.safeParse({ ...base, country_code: 'US', account_type: 'employer' }).success).toBe(true);
  });
  it('cannot register as staff or admin, and enforces password length', () => {
    expect(registerInput.safeParse({ ...base, account_type: 'admin' }).success).toBe(false);
    expect(registerInput.safeParse({ ...base, account_type: 'staff' }).success).toBe(false);
    expect(registerInput.safeParse({ ...base, password: 'short' }).success).toBe(false);
  });
});

describe('profileUpdateInput', () => {
  it('rejects protected or unknown fields (no self-verification, no role changes)', () => {
    for (const k of ['verification_status', 'account_status', 'roles', 'role', 'account_type', 'avatar_path']) {
      expect(profileUpdateInput.safeParse({ [k]: 'approved' }).success).toBe(false);
    }
  });
  it('only allows http(s) websites', () => {
    expect(profileUpdateInput.safeParse({ website: 'javascript:alert(1)' }).success).toBe(false);
    expect(profileUpdateInput.safeParse({ website: 'https://example.com' }).success).toBe(true);
    expect(profileUpdateInput.safeParse({ website: '' }).success).toBe(true);
  });
});
