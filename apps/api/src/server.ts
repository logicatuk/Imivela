import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { Imivela, ApiError } from './core.ts';

export function createApp(app: Imivela, storeKind = 'json') {
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,authorization,stripe-signature', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' });
    res.end(JSON.stringify(body));
  };
  const readRaw = (req: IncomingMessage, limit = 1_000_000) => new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(new ApiError(413, 'payload_too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
  const readBody = async (req: IncomingMessage) => { try { const r = await readRaw(req); return r.length ? JSON.parse(r.toString()) : {}; } catch (e) { if (e instanceof ApiError) throw e; return {}; } };
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname; const method = req.method ?? 'GET';
    if (method === 'OPTIONS') return send(res, 204, {});
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '') || url.searchParams.get('token') || undefined;
    try {
      if (path.startsWith('/uploads/') && method === 'GET') {
        const f = app.storage.get(path.slice('/uploads/'.length));
        if (!f) return send(res, 404, { error: 'not_found' });
        res.writeHead(200, { 'content-type': f.mime, 'cache-control': 'private, max-age=3600', 'access-control-allow-origin': '*' });
        return res.end(f.data);
      }
      if (path === '/profile/photos' && method === 'POST') {
        const raw = await readRaw(req, 12_000_000); let data = raw;
        if ((req.headers['content-type'] ?? '').includes('application/json')) {
          const j = JSON.parse(raw.toString() || '{}');
          data = Buffer.from(String(j.base64 ?? '').replace(/^data:[^;]+;base64,/, ''), 'base64');
        }
        return send(res, 201, app.uploadPhoto(token, data));
      }
      if (path.startsWith('/webhooks/') && method === 'POST') {
        const raw = (await readRaw(req)).toString();
        if (path === '/webhooks/stripe') return send(res, 200, app.stripeWebhook(raw, String(req.headers['stripe-signature'] ?? '')));
        if (path === '/webhooks/revenuecat') return send(res, 200, app.revenueCatWebhook(raw, String(req.headers.authorization ?? '')));
        if (path === '/webhooks/paypal') return send(res, 200, app.paypalWebhook(raw, Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v ?? '')]))));
        return send(res, 404, { error: 'not_found', path });
      }
      const b = method === 'GET' || method === 'DELETE' ? {} : await readBody(req);
      const q = Object.fromEntries(url.searchParams);
      // realtime-ready: Server-Sent Events (swap for Socket.IO/Redis at scale)
      if (path === '/events' && method === 'GET') {
        app.me(token); // auth check
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'access-control-allow-origin': '*' });
        res.write('event: ready\ndata: {}\n\n');
        const onMsg = (e: unknown) => res.write(`event: message\ndata: ${JSON.stringify(e)}\n\n`);
        const onMatch = (e: unknown) => res.write(`event: match\ndata: ${JSON.stringify(e)}\n\n`);
        app.events.on('message', onMsg); app.events.on('match', onMatch);
        req.on('close', () => { app.events.off('message', onMsg); app.events.off('match', onMatch); });
        return;
      }
      const routes: [string, string, () => unknown][] = [
        ['GET', '/health', () => ({ ok: true, service: 'imivela-api', version: '0.3.0', store: storeKind, providers: app.providers() })],
        ['GET', '/providers', () => app.providers()],
        ['GET', '/auth/providers', () => ({ email: 'live', otpEmail: app.messaging.emailState(), otpSms: app.messaging.smsState(), apple: app.providerAuth('apple').state, google: app.providerAuth('google').state, microsoft: app.providerAuth('microsoft').state, phone: app.providerAuth('phone').state })],
        ['POST', '/auth/register', () => app.register(b)],
        ['POST', '/auth/login', () => app.login(b)],
        ['GET', '/auth/me', () => app.me(token)],
        ['DELETE', '/auth/me', () => app.deleteAccount(token)],
        ['PUT', '/profile', () => app.updateProfile(token, b)],
        ['GET', '/discovery/deck', () => app.deck(token, { city: q.city, minAge: q.minAge ? +q.minAge : undefined, maxAge: q.maxAge ? +q.maxAge : undefined, limit: q.limit ? +q.limit : undefined })],
        ['POST', '/discovery/swipe', () => app.swipe(token, b.targetId, b.kind)],
        ['POST', '/discovery/undo', () => app.undoSwipe(token)],
        ['GET', '/discovery/who-liked-me', () => app.whoLikedMe(token)],
        ['GET', '/matches', () => app.matches(token)],
        ['GET', '/entitlements', () => app.entitlements(token)],
        ['POST', '/safety/block', () => app.block(token, b.targetId)],
        ['POST', '/safety/report', () => app.report(token, b.targetId, b.reason, b.details)],
        ['POST', '/auth/otp/request', () => app.requestOtp(b.channel ?? 'email', b.destination, b.purpose ?? 'login')],
        ['POST', '/auth/otp/verify', () => app.verifyOtp(b.channel ?? 'email', b.destination, b.code, b.purpose ?? 'login')],
        ['POST', '/auth/password-reset/request', () => app.requestPasswordReset(b.email)],
        ['POST', '/auth/password-reset/confirm', () => app.resetPassword(b.email, b.code, b.newPassword)],
        ['GET', '/profile/onboarding', () => app.onboarding(token)],
        ['GET', '/profile/photos', () => app.myPhotos(token)],
        ['POST', '/checkout', () => app.checkout(token, b.plan, b.via ?? 'stripe')],
        ['POST', '/waitlist', () => app.joinWaitlist(b.email, b.city ?? '')],
        ['GET', '/settings', () => app.mySettings(token)],
        ['PUT', '/settings', () => app.updateSettings(token, b)],
        ['GET', '/notifications', () => app.notifications(token)],
        ['POST', '/notifications/read', () => app.markNotificationsRead(token)],
        ['POST', '/push/register', () => app.registerPushToken(token, b.token, b.platform ?? 'expo')],
        ['GET', '/me/export', () => app.exportMyData(token)],
        ['GET', '/admin/moderation', () => app.adminModerationQueue(token)],
        ['GET', '/admin/flags', () => app.adminFlags(token)],
        ['GET', '/admin/payments', () => app.adminPayments(token)],
        ['GET', '/admin/waitlist', () => app.adminWaitlist(token)],
        ['POST', '/admin/broadcast', () => app.adminBroadcast(token, b.title, b.body)],
        ['GET', '/admin/dashboard', () => app.adminDashboard(token)],
        ['GET', '/admin/users', () => app.adminSearchUsers(token, q.q ?? '')],
        ['GET', '/admin/reports', () => app.adminReports(token)],
        ['GET', '/admin/audit', () => app.adminAudit(token)],
      ];
      const provider = path.match(/^\/auth\/provider\/([^/]+)$/);
      if (provider && method === 'GET') return send(res, 200, app.providerAuth(provider[1]));
      const photoDel = path.match(/^\/profile\/photos\/([^/]+)$/);
      if (photoDel && method === 'DELETE') return send(res, 200, app.deletePhoto(token, photoDel[1]));
      const review = path.match(/^\/admin\/moderation\/([^/]+)\/review$/);
      if (review && method === 'POST') return send(res, 200, app.adminReviewPhoto(token, review[1], !!b.approve));
      const flag = path.match(/^\/admin\/flags\/([^/]+)$/);
      if (flag && method === 'PUT') return send(res, 200, app.adminSetFlag(token, flag[1], !!b.enabled));
      const matchMsgs = path.match(/^\/matches\/([^/]+)\/messages$/);
      if (matchMsgs && method === 'GET') return send(res, 200, app.messages(token, matchMsgs[1]));
      if (matchMsgs && method === 'POST') return send(res, 201, app.sendMessage(token, matchMsgs[1], b.body));
      const unmatch = path.match(/^\/matches\/([^/]+)\/unmatch$/);
      if (unmatch && method === 'POST') return send(res, 200, app.unmatch(token, unmatch[1]));
      const rep = path.match(/^\/admin\/reports\/([^/]+)\/resolve$/);
      if (rep && method === 'POST') return send(res, 200, app.adminResolveReport(token, rep[1], b.status ?? 'resolved'));
      const ban = path.match(/^\/admin\/users\/([^/]+)\/ban$/);
      if (ban && method === 'POST') return send(res, 200, app.adminSetBan(token, ban[1], !!b.banned, !!b.shadow));
      const plan = path.match(/^\/admin\/users\/([^/]+)\/plan$/);
      if (plan && method === 'POST') return send(res, 200, app.adminSetPlan(token, plan[1], b.plan));
      const hit = routes.find(([m, p]) => m === method && p === path);
      if (!hit) return send(res, 404, { error: 'not_found', path });
      return send(res, path === '/auth/register' ? 201 : 200, hit[2]());
    } catch (e) {
      if (e instanceof ApiError) return send(res, e.status, { error: e.code, message: e.message });
      console.error(e); return send(res, 500, { error: 'internal' });
    }
  });
}
