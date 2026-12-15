import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Imivela, MemoryStore, ApiError } from '../src/core.ts';
import { createApp } from '../src/server.ts';

const mk = () => new Imivela(new MemoryStore(), 'test-secret');
const reg = (app: Imivela, email: string, name = 'Sam', gender = 'woman', dob = '1996-05-01') =>
  app.register({ email, password: 'long-password-1', dob, displayName: name, gender, city: 'London' });
const code = (fn: () => unknown) => { try { fn(); return 'no-throw'; } catch (e) { return e instanceof ApiError ? e.code : String(e); } };

test('auth: register/login/me, wrong password, duplicate, under-18, short password', () => {
  const app = mk(); const a = reg(app, 'a@test.dev');
  assert.ok(a.token); assert.equal(app.me(a.token).user.email, 'a@test.dev');
  assert.ok(app.login({ email: 'a@test.dev', password: 'long-password-1' }).token);
  assert.equal(code(() => app.login({ email: 'a@test.dev', password: 'wrong-password' })), 'invalid_credentials');
  assert.equal(code(() => reg(app, 'a@test.dev')), 'email_taken');
  assert.equal(code(() => reg(app, 'kid@test.dev', 'Kid', 'woman', '2015-01-01')), 'must_be_18_plus');
  assert.equal(code(() => app.register({ email: 'x@test.dev', password: 'short', dob: '1990-01-01', displayName: 'X', gender: 'man' })), 'password_too_short');
  assert.equal(code(() => app.me('garbage.token.here')), 'invalid_token');
  // password never stored in plain text
  assert.ok(!JSON.stringify(app.db).includes('long-password-1'));
});

test('profile CRUD + validation', () => {
  const app = mk(); const a = reg(app, 'a@test.dev');
  const p = app.updateProfile(a.token, { bio: 'Hello', interests: ['art'], photos: ['https://cdn.example/p.jpg'] });
  assert.equal(p.bio, 'Hello'); assert.equal(p.photos.length, 1);
  assert.equal(code(() => app.updateProfile(a.token, { photos: ['http://insecure/p.jpg'] })), 'invalid_photos');
});

test('discovery, mutual like -> match, messaging, unread, unmatch', () => {
  const app = mk(); const a = reg(app, 'a@test.dev', 'Ana'); const b = reg(app, 'b@test.dev', 'Bea');
  assert.equal(app.deck(a.token).profiles[0].id, b.user.id);
  assert.equal(app.swipe(a.token, b.user.id, 'like').match, null);
  const m = app.swipe(b.token, a.user.id, 'like').match; assert.ok(m);
  assert.equal(app.matches(a.token).length, 1);
  const msg = app.sendMessage(a.token, m!.id, 'Hi Bea');
  assert.equal(app.matches(b.token)[0].unread, 1);
  assert.equal(app.messages(b.token, m!.id)[0].body, 'Hi Bea');
  assert.equal(app.matches(b.token)[0].unread, 0);
  assert.ok(msg.id);
  app.unmatch(a.token, m!.id);
  assert.equal(code(() => app.sendMessage(a.token, m!.id, 'again')), 'match_not_found');
});

test('demo profiles labelled, never match/message', () => {
  const app = mk(); app.seedDemo(); const a = reg(app, 'a@test.dev');
  const deck = app.deck(a.token).profiles;
  assert.ok(deck.length >= 3 && deck.every(p => p.isDemo && p.demoLabel));
  const r = app.swipe(a.token, deck[0].id, 'like');
  assert.equal(r.match, null); assert.equal(r.demo, true);
});

test('freemium: free like limit, superlike gate, who-liked-me blur, undo gate', () => {
  const app = mk(); const a = reg(app, 'a@test.dev');
  for (let i = 0; i < 31; i++) reg(app, `u${i}@test.dev`, `U${i}`);
  const deck = app.deck(a.token, { limit: 50 }).profiles;
  for (let i = 0; i < 30; i++) app.swipe(a.token, deck[i].id, 'like');
  assert.equal(code(() => app.swipe(a.token, deck[30].id, 'like')), 'daily_like_limit');
  const app2 = mk(); const c = reg(app2, 'c@test.dev'); const d = reg(app2, 'd@test.dev', 'Dee');
  assert.equal(code(() => app2.swipe(c.token, d.user.id, 'superlike')), 'superlike_requires_upgrade');
  app2.swipe(d.token, c.user.id, 'like');
  const w = app2.whoLikedMe(c.token); assert.equal(w.count, 1); assert.equal(w.blurred, true);
  assert.equal(code(() => app2.undoSwipe(d.token)), 'undo_requires_upgrade');
  assert.equal(app2.entitlements(c.token).checkout, 'not_configured');
});

test('block + report + admin flow', () => {
  const app = mk(); app.seedAdmin('admin@test.dev', 'admin-password-1');
  const admin = app.login({ email: 'admin@test.dev', password: 'admin-password-1' });
  const a = reg(app, 'a@test.dev'); const b = reg(app, 'b@test.dev', 'Bea');
  assert.equal(code(() => app.adminDashboard(a.token)), 'admin_required');
  const r = app.report(a.token, b.user.id, 'harassment', 'details');
  app.block(a.token, b.user.id);
  assert.equal(app.deck(a.token).profiles.length, 0);
  assert.equal(app.adminDashboard(admin.token).reportsOpen, 1);
  app.adminResolveReport(admin.token, r.id, 'resolved');
  app.adminSetBan(admin.token, b.user.id, true);
  assert.equal(code(() => app.login({ email: 'b@test.dev', password: 'long-password-1' })), 'account_banned');
  app.adminSetPlan(admin.token, a.user.id, 'gold');
  assert.equal(app.me(a.token).user.plan, 'gold');
  assert.ok(app.adminAudit(admin.token).length >= 3);
});

test('HTTP end-to-end + SSE ready', async () => {
  const app = mk(); app.seedDemo();
  const server = createApp(app); await new Promise<void>(r => server.listen(0, r));
  const port = (server.address() as any).port; const base = `http://127.0.0.1:${port}`;
  try {
    assert.equal((await (await fetch(`${base}/health`)).json()).ok, true);
    const regRes = await fetch(`${base}/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'http@test.dev', password: 'long-password-1', dob: '1994-01-01', displayName: 'Http', gender: 'woman' }) });
    assert.equal(regRes.status, 201); const { token } = await regRes.json();
    const deck = await (await fetch(`${base}/discovery/deck`, { headers: { authorization: `Bearer ${token}` } })).json();
    assert.ok(deck.profiles.length >= 3);
    const bad = await fetch(`${base}/discovery/deck`);
    assert.equal(bad.status, 401);
    const sse = await fetch(`${base}/events?token=${token}`);
    const reader = sse.body!.getReader(); const first = await reader.read();
    assert.ok(new TextDecoder().decode(first.value).includes('ready'));
    await reader.cancel();
  } finally { server.close(); }
});
