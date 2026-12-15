// Provider abstractions — signature-ready, honestly not_configured without Omar's accounts.
// No fake sends/charges: every adapter reports its real configuration state.
import { createHmac, timingSafeEqual, randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs';
import { join, basename } from 'node:path';

export type ProviderState = 'live' | 'not_configured' | 'needs_account';
const env = (k: string) => (process.env[k] ?? '').trim();
const eq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// ---------- AI moderation (local heuristic now; swap for vendor API) ----------
export interface ModerationVerdict { action: 'allow' | 'review' | 'block'; reasons: string[]; provider: string }
const BLOCKLIST = [/\b(?:whatsapp|telegram|signal)\b.*\b\d{6,}/i, /\b(?:send|wire)\s+(?:money|crypto|bitcoin|gift ?card)/i,
  /\b(?:investment|forex|crypto)\s+(?:opportunity|guaranteed)/i, /https?:\/\/\S+/i];
export function moderateText(text: string): ModerationVerdict {
  const reasons = BLOCKLIST.filter(r => r.test(text)).map((_, i) => `heuristic_${i}`);
  if (env('AI_MODERATION_API_KEY')) return { action: reasons.length ? 'review' : 'allow', reasons, provider: 'vendor_configured_local_prefilter' };
  return { action: reasons.length ? 'review' : 'allow', reasons, provider: 'local_heuristic' };
}
export function moderateImageMeta(mime: string, bytes: number): ModerationVerdict {
  const reasons: string[] = [];
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) reasons.push('unsupported_type');
  if (bytes > 8 * 1024 * 1024) reasons.push('too_large');
  // Every uploaded photo enters the human queue until a vendor AI account exists.
  return { action: reasons.length ? 'block' : 'review', reasons, provider: env('AI_MODERATION_API_KEY') ? 'vendor_configured' : 'human_queue' };
}

// ---------- Photo storage (local disk now; S3-compatible later) ----------
export class LocalPhotoStorage {
  dir: string;
  constructor(dir = process.env.UPLOAD_DIR ?? 'data/uploads') { this.dir = dir; }
  put(id: string, ext: string, data: Buffer): string {
    mkdirSync(this.dir, { recursive: true });
    const name = `${id}.${ext}`; writeFileSync(join(this.dir, name), data);
    return `/uploads/${name}`;
  }
  get(name: string): { data: Buffer; mime: string } | null {
    const safe = basename(name); const p = join(this.dir, safe);
    if (!existsSync(p)) return null;
    const mime = safe.endsWith('.png') ? 'image/png' : safe.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    return { data: readFileSync(p), mime };
  }
  remove(url: string) { const p = join(this.dir, basename(url)); if (existsSync(p)) unlinkSync(p); }
  state(): ProviderState { return env('S3_BUCKET') ? 'live' : 'not_configured'; } // local disk works; S3 pending
}
export function sniffImage(data: Buffer): { mime: string; ext: string } | null {
  if (data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (data.length > 12 && data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

// ---------- Email / SMS OTP ----------
export interface OutboxItem { channel: 'email' | 'sms'; to: string; subject?: string; body: string; at: string; delivered: boolean; provider: string }
export class Messaging {
  outbox: OutboxItem[] = [];
  emailState(): ProviderState { return env('RESEND_API_KEY') || env('SMTP_URL') ? 'live' : 'not_configured'; }
  smsState(): ProviderState { return env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN') ? 'live' : 'needs_account'; }
  // Local mode records to outbox (dev console). Real send wired when keys exist —
  // deliberately not faked: delivered=false until a provider account is connected.
  sendEmail(to: string, subject: string, body: string): OutboxItem {
    const item: OutboxItem = { channel: 'email', to, subject, body, at: new Date().toISOString(), delivered: false, provider: this.emailState() === 'live' ? 'configured_unwired' : 'local_outbox' };
    this.outbox.push(item); if (process.env.NODE_ENV !== 'test') console.log(`[email:${item.provider}] ${to} ${subject}`);
    return item;
  }
  sendSms(to: string, body: string): OutboxItem {
    const item: OutboxItem = { channel: 'sms', to, body, at: new Date().toISOString(), delivered: false, provider: this.smsState() === 'live' ? 'twilio_configured_unwired' : 'needs_twilio' };
    this.outbox.push(item); if (process.env.NODE_ENV !== 'test') console.log(`[sms:${item.provider}] ${to}`);
    return item;
  }
}
export const newOtpCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const hashCode = (code: string, secret: string) => createHmac('sha256', secret).update(code).digest('hex');

// ---------- Push (Expo/FCM/APNs) ----------
export class Push {
  state(): ProviderState { return env('EXPO_ACCESS_TOKEN') || env('FCM_SERVER_KEY') || env('APNS_KEY_ID') ? 'live' : 'needs_account'; }
  async send(tokens: string[], title: string, body: string) {
    if (this.state() !== 'live') return { sent: 0, queued: tokens.length, state: this.state(), note: 'Push needs Expo/FCM/APNs account; notification stored in-app instead.' };
    // Expo push endpoint is keyless for basic sends; only attempted when configured.
    let sent = 0;
    for (const to of tokens.filter(x => x.startsWith('ExponentPushToken'))) {
      const r = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to, title, body }) }).catch(() => null);
      if (r?.ok) sent++;
    }
    return { sent, queued: tokens.length - sent, state: this.state() };
  }
}

// ---------- Payments: Stripe / PayPal / RevenueCat ----------
export interface WebhookResult { ok: boolean; state: ProviderState | 'bad_signature'; event?: any; userId?: string; plan?: string; kind?: string }
export class Payments {
  stripeState(): ProviderState { return env('STRIPE_SECRET_KEY') && env('STRIPE_WEBHOOK_SECRET') ? 'live' : 'needs_account'; }
  paypalState(): ProviderState { return env('PAYPAL_CLIENT_ID') && env('PAYPAL_WEBHOOK_ID') ? 'live' : 'needs_account'; }
  revenueCatState(): ProviderState { return env('REVENUECAT_API_KEY') ? 'live' : 'needs_account'; }
  checkout(plan: string, via: string) {
    const state = via === 'paypal' ? this.paypalState() : via === 'revenuecat' ? this.revenueCatState() : this.stripeState();
    return { checkout: 'not_configured' as const, plan, via, state,
      note: 'No charge taken. Connect Omar Stripe/PayPal (web) or RevenueCat+store IAP (apps) to enable checkout.' };
  }
  // Stripe signature: header `t=<ts>,v1=<hmac_sha256(secret, "t.rawBody")>`
  verifyStripe(rawBody: string, sigHeader: string, secret = env('STRIPE_WEBHOOK_SECRET')): WebhookResult {
    if (!secret) return { ok: false, state: 'needs_account' };
    const parts = Object.fromEntries(sigHeader.split(',').map(p => p.split('=') as [string, string]));
    if (!parts.t || !parts.v1) return { ok: false, state: 'bad_signature' };
    if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return { ok: false, state: 'bad_signature' };
    const expect = createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex');
    if (!eq(expect, parts.v1)) return { ok: false, state: 'bad_signature' };
    const event = JSON.parse(rawBody);
    const obj = event.data?.object ?? {};
    return { ok: true, state: 'live', event, kind: event.type, userId: obj.metadata?.userId ?? obj.client_reference_id, plan: obj.metadata?.plan };
  }
  // PayPal verification needs their API (OAuth + verify-webhook-signature) — signature-ready stub.
  verifyPayPal(rawBody: string, headers: Record<string, string>): WebhookResult {
    if (this.paypalState() !== 'live') return { ok: false, state: 'needs_account' };
    const required = ['paypal-transmission-id', 'paypal-transmission-time', 'paypal-transmission-sig', 'paypal-cert-url', 'paypal-auth-algo'];
    if (required.some(h => !headers[h])) return { ok: false, state: 'bad_signature' };
    const event = JSON.parse(rawBody);
    return { ok: false, state: 'needs_account', event, kind: event.event_type,
      userId: event.resource?.custom_id, plan: event.resource?.plan_id };
    // TODO(when account exists): POST /v1/notifications/verify-webhook-signature, then ok=true.
  }
  // RevenueCat: shared-secret Authorization header configured in their dashboard.
  verifyRevenueCat(rawBody: string, authHeader: string, secret = env('REVENUECAT_WEBHOOK_SECRET')): WebhookResult {
    if (!secret) return { ok: false, state: 'needs_account' };
    if (!eq(authHeader.replace(/^Bearer /, ''), secret)) return { ok: false, state: 'bad_signature' };
    const event = JSON.parse(rawBody).event ?? {};
    const plan = (event.entitlement_ids?.[0] ?? '').toLowerCase();
    return { ok: true, state: 'live', event, kind: event.type, userId: event.app_user_id, plan: ['plus', 'gold', 'platinum'].includes(plan) ? plan : undefined };
  }
}
export const providerStates = () => ({
  email: new Messaging().emailState(), sms: new Messaging().smsState(), push: new Push().state(),
  stripe: new Payments().stripeState(), paypal: new Payments().paypalState(), revenueCat: new Payments().revenueCatState(),
  aiModeration: env('AI_MODERATION_API_KEY') ? 'live' : 'human_queue_local_heuristic',
  photoStorage: env('S3_BUCKET') ? 's3_configured' : 'local_disk',
  apple: env('APPLE_CLIENT_ID') ? 'configured' : 'needs_account', google: env('GOOGLE_CLIENT_ID') ? 'configured' : 'needs_account',
  microsoft: env('MICROSOFT_CLIENT_ID') ? 'configured' : 'needs_account',
});
