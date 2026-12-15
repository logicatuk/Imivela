import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Imivela, MemoryStore, ApiError } from '../src/core.ts';
import { createApp } from '../src/server.ts';
import { PostgresStore } from '../src/postgres.ts';
import { Payments, moderateText, sniffImage } from '../src/providers.ts';

process.env.NODE_ENV = 'test';
const mk = () => { const app = new Imivela(new MemoryStore(), 'test-secret'); app.storage.dir = mkdtempSync(join(tmpdir(), 'imivela-up-')); return app; };
const reg = (app: Imivela, email: string, name = 'Sam') => app.register({ email, password: 'long-password-1', dob: '1996-05-01', displayName: name, gender: 'woman', city: 'London' });
const code = (fn: () => unknown) => { try { fn(); return 'no-throw'; } catch (e) { return e instanceof ApiError ? e.code : String(e); } };
const PNG = Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), Buffer.alloc(64, 1)]);

test('photo upload -> moderation queue -> approve public / reject hidden', () => {
  const app = mk(); app.seedAdmin('admin@test.dev', 'admin-password-1');
  const admin = app.login({ email: 'admin@test.dev', password: 'admin-password-1' });
  const a = reg(app, 'a@test.dev'); const b = reg(app, 'b@test.dev', 'Bea');
  const up = app.uploadPhoto(a.token, PNG);
  assert.equal(up.photo.status, 'pending');
  assert.equal(app.deck(b.token).profiles.find(p => p.id === a.user.id)?.photos.length, 0); // not public yet
  assert.equal(app.adminModerationQueue(admin.token).length, 1);
  app.adminReviewPhoto(admin.token, up.photo.id, true);
  assert.equal(app.deck(b.token).profiles.find(p => p.id === a.user.id)?.photos.length, 1);
  assert.ok(app.storage.get(up.photo.url.split('/').pop()!));
  const up2 = app.uploadPhoto(a.token, PNG);
  app.adminReviewPhoto(admin.token, up2.photo.id, false);
  assert.equal(app.myPhotos(a.token).filter(p => p.status === 'approved').length, 1);
  assert.equal(code(() => app.uploadPhoto(a.token, Buffer.from('not an image'))), 'invalid_image');
  assert.equal(sniffImage(PNG)?.mime, 'image/png');
});

test('OTP email login + password reset + provider honesty', () => {
  const app = mk(); const a = reg(app, 'a@test.dev');
  const r = app.requestOtp('email', 'a@test.dev');
  assert.ok(r.devCode); assert.equal(r.sent, false); // local outbox, not faked delivery
  assert.equal(code(() => app.verifyOtp('email', 'a@test.dev', '000000')), 'otp_invalid');
  const v = app.verifyOtp('email', 'a@test.dev', r.devCode!);
  assert.ok((v as any).token);
  const rr = app.requestPasswordReset('a@test.dev');
  app.resetPassword('a@test.dev', rr.devCode!, 'new-long-password');
  assert.ok(app.login({ email: 'a@test.dev', password: 'new-long-password' }).token);
  assert.equal(app.providerAuth('apple').state, 'needs_account');
  assert.equal(app.providerAuth('google').authUrl, null);
  assert.ok(a.token);
});

test('waitlist, settings/i18n, onboarding, notifications, push register, export', () => {
  const app = mk(); app.seedDemo(); const a = reg(app, 'a@test.dev');
  assert.equal(app.joinWaitlist('w@test.dev', 'London').position, 1);
  assert.equal(code(() => app.joinWaitlist('bad')), 'invalid_email');
  assert.equal(app.updateSettings(a.token, { locale: 'ar' }).settings.locale, 'ar');
  assert.equal(code(() => app.updateSettings(a.token, { locale: 'xx' })), 'invalid_locale');
  const ob = app.onboarding(a.token); assert.ok(ob.percent > 0 && ob.percent < 100);
  assert.equal(app.registerPushToken(a.token, 'ExponentPushToken[abc]').pushState, 'needs_account');
  app.adminBroadcast; // referenced
  app.seedAdmin('admin@test.dev', 'admin-password-1');
  const admin = app.login({ email: 'admin@test.dev', password: 'admin-password-1' });
  assert.equal(app.adminBroadcast(admin.token, 'Hello', 'Welcome').sentInApp, 1);
  assert.equal(app.notifications(a.token).length, 1);
  app.markNotificationsRead(a.token); assert.ok(app.notifications(a.token)[0].readAt);
  assert.equal(app.exportMyData(a.token).user.email, 'a@test.dev');
  assert.equal(app.adminWaitlist(admin.token).length, 1);
  assert.equal(app.adminFlags(admin.token).waitlist, true);
  app.adminSetFlag(admin.token, 'waitlist', false);
  assert.equal(code(() => app.joinWaitlist('w2@test.dev')), 'waitlist_closed');
});

test('payments: checkout not_configured, Stripe+RevenueCat webhook signatures -> entitlement, PayPal stub', () => {
  const app = mk(); const a = reg(app, 'a@test.dev');
  assert.equal(app.checkout(a.token, 'gold', 'stripe').checkout, 'not_configured');
  assert.equal(code(() => app.stripeWebhook('{}', 't=1,v1=bad')), 'needs_account'); // no secret configured
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  try {
    const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { metadata: { userId: a.user.id, plan: 'gold' } } } });
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', 'whsec_test').update(`${ts}.${body}`).digest('hex');
    assert.equal(code(() => app.stripeWebhook(body, `t=${ts},v1=deadbeef`)), 'bad_signature');
    const r = app.stripeWebhook(body, `t=${ts},v1=${sig}`);
    assert.equal(r.applied, true); assert.equal(app.me(a.token).user.plan, 'gold');
  } finally { delete process.env.STRIPE_WEBHOOK_SECRET; }
  process.env.REVENUECAT_WEBHOOK_SECRET = 'rc_test';
  try {
    const body = JSON.stringify({ event: { type: 'INITIAL_PURCHASE', app_user_id: a.user.id, entitlement_ids: ['platinum'] } });
    assert.equal(code(() => app.revenueCatWebhook(body, 'Bearer wrong')), 'bad_signature');
    assert.equal(app.revenueCatWebhook(body, 'Bearer rc_test').plan, 'platinum');
  } finally { delete process.env.REVENUECAT_WEBHOOK_SECRET; }
  assert.equal(new Payments().verifyPayPal('{}', {}).state, 'needs_account');
  assert.equal(moderateText('send money via whatsapp 1234567').action, 'review');
  assert.equal(moderateText('hello, nice profile').action, 'allow');
});

test('HTTP phase3: waitlist, providers, photo upload+serve, checkout', async () => {
  const app = mk(); app.seedDemo();
  const server = createApp(app); await new Promise<void>(r => server.listen(0, r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.version, '0.3.0'); assert.equal(health.providers.stripe, 'needs_account');
    const wl = await fetch(`${base}/waitlist`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'w@test.dev', city: 'London' }) });
    assert.equal(wl.status, 200);
    const regRes = await fetch(`${base}/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'http@test.dev', password: 'long-password-1', dob: '1994-01-01', displayName: 'Http', gender: 'woman' }) });
    const { token } = await regRes.json();
    const up = await fetch(`${base}/profile/photos`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'image/png' }, body: PNG });
    assert.equal(up.status, 201); const upj = await up.json(); assert.equal(upj.photo.status, 'pending');
    const served = await fetch(`${base}${upj.photo.url}`);
    assert.equal(served.status, 200); assert.equal(served.headers.get('content-type'), 'image/png');
    const co = await (await fetch(`${base}/checkout`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ plan: 'plus', via: 'paypal' }) })).json();
    assert.equal(co.checkout, 'not_configured');
    const prov = await (await fetch(`${base}/auth/provider/apple`)).json();
    assert.equal(prov.state, 'needs_account');
  } finally { server.close(); }
});

test('Postgres: migration SQL + PostgresStore on real Postgres (PGlite WASM)', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const sql = readFileSync(new URL('../prisma/migrations/20261210000000_init/migration.sql', import.meta.url), 'utf8');
  await db.exec(sql);
  const tables = await db.query(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public'`);
  assert.ok((tables.rows[0] as any).n >= 20, `tables=${(tables.rows[0] as any).n}`);
  // adapt PGlite to PgClientLike ($1 params supported)
  const client = { query: async (q: string, params?: unknown[]) => db.query(q, params as any[]) as Promise<any> };
  const store = await PostgresStore.connect('postgresql://unused', client as any);
  const app = new Imivela(store, 'test-secret'); app.storage.dir = mkdtempSync(join(tmpdir(), 'imivela-up-'));
  app.seedDemo(); const a = reg(app, 'pg@test.dev', 'Pg');
  await store.flush();
  const store2 = await PostgresStore.connect('postgresql://unused', client as any);
  const app2 = new Imivela(store2, 'test-secret');
  assert.equal(app2.me(a.token).user.email, 'pg@test.dev');       // persisted + reloaded from Postgres
  assert.equal(app2.db.users.filter(u => u.isDemo).length, 3);
  await db.close();
});
