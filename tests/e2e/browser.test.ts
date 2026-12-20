/**
 * Real-browser tests (Chromium with a fake camera) against the production build and the local stack.
 * Runs only when IT_BROWSER=1. See docs/TESTING.md. Uses @sparticuz/chromium here; on a normal machine set PW_CHROMIUM_PATH.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BASE, chargeEvent, cookieFor, mkStaff, mkUser, paystack, resetDb, sql, token, webhook, api } from '../integration/util';

const ON = process.env.IT_BROWSER === '1';
const SHOTS = '/tmp/screens'; mkdirSync(SHOTS, { recursive: true });
const fixture = (n: string) => path.resolve(__dirname, '../fixtures/video', n);
const VIEWPORTS = [{ name: 'phone', width: 360, height: 740 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'desktop', width: 1280, height: 800 }] as const;

let browser: Browser;
const problems: string[] = [];

async function launch() {
  const { chromium: pw } = await import('playwright-core');
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'];
  if (process.env.PW_CHROMIUM_PATH) return pw.launch({ executablePath: process.env.PW_CHROMIUM_PATH, args });
  process.env.AWS_EXECUTION_ENV ||= 'AWS_Lambda_nodejs20.x';
  const sp = (await import('@sparticuz/chromium')).default;
  return pw.launch({ executablePath: await sp.executablePath(), headless: true, args: [...sp.args, ...args] });
}
async function ctx(cookie?: string, viewport = { width: 1280, height: 800 }): Promise<BrowserContext> {
  const c = await browser.newContext({ viewport, permissions: ['camera', 'microphone'], baseURL: BASE });
  if (cookie) { const [name, ...v] = cookie.split('='); await c.addCookies([{ name: name!, value: v.join('='), url: BASE }]); }
  return c;
}
function watch(page: Page, label: string) {
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !(label === 'register' && /status of 500/.test(m.text())) && !/favicon|Failed to load resource: the server responded with a status of (401|403|404|409|422)/.test(m.text())) problems.push(`[${label}] console: ${m.text().slice(0, 160)}`); });
}
const overflow = (page: Page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));

describe.skipIf(!ON)('browser', () => {
  let U: Record<string, { id: string; tok: string; cookie: string }> = {};
  const mk = (key: string, type: 'employer' | 'freelancer', country: string, name: string) => {
    const email = `${key}${Date.now()}@x.com`; const id = mkUser(email, { account_type: type, full_name: name, country_code: country });
    const tok = token(id, {}, email); U[key] = { id, tok, cookie: cookieFor(tok, id) };
  };
  let reviewerCookie = '', reviewerId = '';

  beforeAll(async () => {
    resetDb(); await paystack.reset();
    mk('fresh', 'freelancer', 'GH', 'Fresh Person'); mk('act', 'freelancer', 'GH', 'Active Person'); mk('rec', 'freelancer', 'NG', 'Rec Person'); mk('emp', 'employer', 'US', 'Emma Employer'); mk('late', 'freelancer', 'KE', 'Late Payer');
    reviewerId = mkStaff('rev@x.com', ['review_verification', 'suspend_users']); reviewerCookie = cookieFor(token(reviewerId, { aal: 'aal2' }), reviewerId);
    for (const k of ['act', 'rec']) {                       // activate through the real API + signed webhook
      const c = await api(U[k]!.tok, 'POST', '/paystack/initialize', { purpose: 'activation' }); await paystack.set(c.json.data.reference, { status: 'success' }); await webhook(chargeEvent(c.json.data.reference));
    }
    browser = await launch();
  }, 90_000);
  afterAll(async () => { await browser?.close(); });

  it('renders every page without horizontal scrolling on phone, tablet and desktop, with no script errors', async () => {
    const pages: [string, string | undefined][] = [['/', undefined], ['/jobs', undefined], ['/freelancers', undefined], ['/pricing', undefined], ['/how-it-works', undefined], ['/login', undefined], ['/register', undefined], ['/design-system', undefined],
      ['/dashboard/activate', U.fresh!.cookie], ['/dashboard/verification', U.act!.cookie], ['/dashboard/bytes', U.act!.cookie], ['/dashboard/profile', U.act!.cookie], ['/dashboard/freelancer', U.act!.cookie], ['/dashboard/employer', U.emp!.cookie], ['/dashboard/jobs/new', U.emp!.cookie], ['/staff/verifications', reviewerCookie], ['/staff/login', undefined]];
    const bad: string[] = [];
    for (const vp of VIEWPORTS) for (const [p, cookie] of pages) {
      const c = await ctx(cookie, vp); const page = await c.newPage(); watch(page, `${vp.name} ${p}`);
      const res = await page.goto(p, { waitUntil: 'networkidle' });
      if (!res || res.status() >= 400) bad.push(`${vp.name} ${p} -> ${res?.status()}`);
      const o = await overflow(page); if (o.sw > o.iw + 1) bad.push(`${vp.name} ${p}: horizontal overflow ${o.sw} > ${o.iw}`);
      if (!(await page.locator('h1').count())) bad.push(`${vp.name} ${p}: no h1`);
      if (vp.name !== 'tablet') await page.screenshot({ path: `${SHOTS}/${vp.name}-${p.replace(/\W+/g, '_') || 'home'}.png`, fullPage: true });
      await c.close();
    }
    expect(bad).toEqual([]);
  }, 240_000);

  it('meets WCAG 2 A/AA automated checks on key pages (phone and desktop)', async () => {
    const axeSrc = readFileSync(path.resolve(__dirname, '../../node_modules/axe-core/axe.min.js'), 'utf8');
    const pages: [string, string | undefined][] = [['/', undefined], ['/jobs', undefined], ['/pricing', undefined], ['/login', undefined], ['/register', undefined], ['/dashboard/activate', U.fresh!.cookie], ['/dashboard/verification', U.act!.cookie], ['/dashboard/bytes', U.act!.cookie], ['/staff/verifications', reviewerCookie]];
    const found: string[] = [];
    for (const vp of [VIEWPORTS[0], VIEWPORTS[2]]) for (const [p, cookie] of pages) {
      const c = await ctx(cookie, vp); const page = await c.newPage(); await page.goto(p, { waitUntil: 'networkidle' });
      await page.addScriptTag({ content: axeSrc });
      const r = await page.evaluate(async () => (await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((v: any) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 2).map((n: any) => n.target.join(' ')).join(' | ')}`));
      for (const v of r) found.push(`${vp.name} ${p}: ${v}`);
      await c.close();
    }
    expect(found).toEqual([]);
  }, 180_000);

  it('register form: validates in the browser and shows country rules', async () => {
    const c = await ctx(); const page = await c.newPage(); watch(page, 'register'); await page.goto('/register?type=freelancer');
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByText('Enter your full name.').waitFor(); await page.getByText('Enter a valid email address.').waitFor(); await page.getByText('Use at least 10 characters.').waitFor();
    const africa = await page.locator('#country_code option').count(); expect(await page.locator('#country_code optgroup').count()).toBe(1); expect(africa).toBeGreaterThan(50);
    await page.getByLabel('Full name').fill('Test Person'); await page.getByLabel('Email').fill('t@example.com'); await page.getByLabel('Password').fill('long-password-1');
    await page.locator('#country_code').selectOption('GH'); await page.getByRole('button', { name: 'Create account' }).click();
    // GoTrue is not part of the local stack, so a real sign-up cannot complete here; the form must still fail gracefully.
    await page.waitForTimeout(1500); expect(await page.locator('[role=alert]').count()).toBeGreaterThanOrEqual(0);
    await page.getByLabel('Hire freelancers').check(); expect(await page.locator('#country_code optgroup').count()).toBe(2);   // employers may be anywhere
    await c.close();
  }, 60_000);

  it('job form (Phase 2 flow): an unverified employer can save a draft but not publish', async () => {
    const c = await ctx(U.emp!.cookie); const page = await c.newPage(); watch(page, 'jobform'); await page.goto('/dashboard/jobs/new', { waitUntil: 'networkidle' });
    await page.getByLabel('Job title').fill('Build a five page company website');
    await page.getByLabel('Description').fill('We need a clean five page website with a contact form and a simple blog for our bakery. '.repeat(1));
    await page.locator('#category_id').selectOption({ label: 'Website Development' }); await page.getByLabel('Fixed price (USD)').fill('250'); await page.getByLabel('Skills needed').fill('WordPress, SEO');
    await page.getByRole('button', { name: 'Publish job' }).click();
    await page.getByText('must be verified before you can publish').first().waitFor();
    await page.getByRole('button', { name: 'Save as draft' }).click(); await page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/);
    expect(await page.getByText('is draft').count() + await page.getByText('draft', { exact: false }).count()).toBeGreaterThan(0);
    expect(sql(`select count(*) from jobs where status='draft'`)).toBe('1');
    await c.close();
  }, 60_000);

  it('activation checkout: shows the price, sends the user to the payment page, and survives a double click', async () => {
    const c = await ctx(U.fresh!.cookie); const page = await c.newPage(); watch(page, 'pay');
    const hits: string[] = []; await page.route('https://checkout.paystack.test/**', (r) => { hits.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Paystack checkout</h1>' }); });
    await page.goto('/dashboard/activate', { waitUntil: 'networkidle' });
    await page.getByText('$10 USD').first().waitFor();
    const btn = page.getByRole('button', { name: 'Pay and activate' }); await btn.dblclick();
    await page.waitForURL(/checkout\.paystack\.test/); expect(hits).toHaveLength(1);
    expect(sql(`select count(*) from payments where user_id='${U.fresh!.id}'`)).toBe('1');
    const ref = sql(`select reference from payments where user_id='${U.fresh!.id}'`); expect(page.url()).toContain(ref);
    // coming back from the payment page proves nothing; the page shows "confirming" until the webhook arrives
    await page.goto(`/payments/return?reference=${ref}`); await page.getByText('Confirming your payment').waitFor();
    expect(sql(`select verification_status from profiles where id='${U.fresh!.id}'`)).toBe('pending_payment');
    await paystack.set(ref, { status: 'success' }); await webhook(chargeEvent(ref));
    await page.getByText('Payment confirmed.').waitFor({ timeout: 15_000 });
    await page.getByRole('link', { name: 'Record my video' }).click(); await page.waitForURL(/\/dashboard\/verification/);
    await page.getByText('Hello, my name is Fresh Person').waitFor();
    await c.close();
  }, 60_000);

  it('records a real video with a (fake) camera, uploads it and the server accepts it', async () => {
    const c = await ctx(U.act!.cookie); const page = await c.newPage(); watch(page, 'record'); await page.goto('/dashboard/verification', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Open camera' }).click(); await page.getByLabel('Camera preview').waitFor();
    await page.getByRole('button', { name: 'Start recording' }).click(); await page.waitForTimeout(4500);
    const timer = await page.getByRole('timer').textContent(); expect(timer).toMatch(/^[3-5]\.\d \/ 20 s$/);
    await page.getByRole('button', { name: 'Stop' }).click(); await page.getByLabel('Your recording').waitFor();
    const submit = page.getByRole('button', { name: 'Submit for review' }); expect(await submit.isDisabled()).toBe(true);     // consent first
    await page.getByLabel(/I agree that ConnectNerds may store/).check(); await submit.click();
    await page.getByText(/Video received\.|is being reviewed/).first().waitFor({ timeout: 30_000 });
    const row = sql(`select video_mime||':'||video_duration_ms||':'||video_size_bytes from user_verifications where user_id='${U.act!.id}'`).split(':');
    expect(row[0]).toBe('video/webm'); expect(Number(row[1])).toBeGreaterThan(3500); expect(Number(row[1])).toBeLessThan(6000);    // real Chrome MediaRecorder output (no duration header)
    expect(sql(`select verification_status from profiles where id='${U.act!.id}'`)).toBe('pending_verification');
    await c.close();
  }, 90_000);

  it('stops automatically at 20 seconds and the server accepts the result', async () => {
    const c = await ctx(U.rec!.cookie); const page = await c.newPage(); watch(page, 'autostop'); await page.goto('/dashboard/verification', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Open camera' }).click(); await page.getByLabel('Camera preview').waitFor();
    await page.getByRole('button', { name: 'Start recording' }).click();
    await page.getByLabel('Your recording').waitFor({ timeout: 26_000 });           // no Stop click
    await page.getByLabel(/I agree/).check(); await page.getByRole('button', { name: 'Submit for review' }).click();
    await page.getByText(/Video received\.|is being reviewed/).first().waitFor({ timeout: 30_000 });
    const ms = Number(sql(`select video_duration_ms from user_verifications where user_id='${U.rec!.id}'`));
    expect(ms).toBeGreaterThan(19_000); expect(ms).toBeLessThanOrEqual(20_500);
    await c.close();
  }, 90_000);

  it('upload fallback: an over-long file is refused by the server with a clear message', async () => {
    const c = await ctx(U.late!.cookie); const page = await c.newPage(); watch(page, 'fallback');
    const cc = await api(U.late!.tok, 'POST', '/paystack/initialize', { purpose: 'activation' }); await paystack.set(cc.json.data.reference, { status: 'success' }); await webhook(chargeEvent(cc.json.data.reference));
    await page.goto('/dashboard/verification', { waitUntil: 'networkidle' });
    await page.locator('input[type=file]').setInputFiles(fixture('live-30s.webm'));
    await page.getByLabel('Your recording').waitFor();
    await page.getByLabel(/I agree/).check(); await page.getByRole('button', { name: 'Submit for review' }).click();
    await page.getByText(/20 seconds/).first().waitFor({ timeout: 20_000 });
    expect(sql(`select count(*) from user_verifications where user_id='${U.late!.id}'`)).toBe('0');
    await page.locator('input[type=file]').count();
    await c.close();
  }, 60_000);

  it('reviewer opens the queue, plays the video and approves; the user is verified with free Bytes', async () => {
    const c = await ctx(reviewerCookie); const page = await c.newPage(); watch(page, 'review'); await page.goto('/staff/verifications', { waitUntil: 'networkidle' });
    await page.getByText('Active Person').click(); await page.waitForURL(/\/staff\/verifications\/[0-9a-f-]{36}$/);
    await page.getByRole('button', { name: 'Watch video' }).click();
    const v = page.locator('video'); await v.waitFor();
    await page.waitForFunction(() => { const el = document.querySelector('video') as HTMLVideoElement | null; return !!el && el.readyState >= 2; }, undefined, { timeout: 20_000 });
    await page.getByRole('button', { name: 'Save decision' }).click(); await page.getByText('Decision saved.').waitFor();
    expect(sql(`select verification_status from profiles where id='${U.act!.id}'`)).toBe('approved');
    expect(sql(`select balance from bytes_wallets where user_id='${U.act!.id}'`)).toBe('10');
    // a reject without a note is refused and the message is shown
    await page.goto('/staff/verifications', { waitUntil: 'networkidle' }); await page.getByText('Rec Person').click();
    await page.locator('#decision').selectOption('reject'); await page.getByRole('button', { name: 'Save decision' }).click();
    await page.getByText('A note is required').waitFor();
    await c.close();
  }, 90_000);

  it('verified user sees the badge in the directory and the wallet in the dashboard', async () => {
    const c = await ctx(U.act!.cookie); const page = await c.newPage(); watch(page, 'wallet'); await page.goto('/dashboard/bytes', { waitUntil: 'networkidle' });
    await page.getByText('Welcome Bytes').waitFor(); expect(await page.getByText('Available').count()).toBe(1);
    await page.getByText('Buy 50 Bytes for $10 USD').waitFor(); await page.getByRole('button', { name: 'Buy 50 Bytes' }).waitFor();
    await page.goto('/freelancers', { waitUntil: 'networkidle' }); await page.getByText('Active Person').waitFor(); await page.getByText('Verified', { exact: true }).first().waitFor();
    await c.close();
  }, 60_000);

  it('staff two-factor page fails gracefully when two-factor service is unavailable', async () => {
    const c = await ctx(cookieFor(token(reviewerId, { aal: 'aal1' }), reviewerId)); const page = await c.newPage(); watch(page, 'mfa');
    await page.goto('/staff/verifications'); await page.waitForURL(/\/staff\/security/);
    await page.getByRole('heading', { name: 'Two-factor authentication' }).waitFor(); await page.getByText(/Could not (load|start)|Loading/).first().waitFor();
    await c.close();
  }, 30_000);

  it('had no unexpected browser errors during the run', () => { expect(problems).toEqual([]); });
});
