// Imivela core domain — zero external dependencies so it runs/tests anywhere.
// Production path: swap JsonStore for Prisma/Postgres (schema in prisma/),
// scrypt -> Argon2id, SSE -> Socket.IO/Redis. Interfaces stay the same.
import { randomBytes, scryptSync, timingSafeEqual, createHmac, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { EventEmitter } from 'node:events';
import { Messaging, Payments, Push, LocalPhotoStorage, sniffImage, moderateText, moderateImageMeta, newOtpCode, hashCode, providerStates } from './providers.ts';

export type Plan = 'free' | 'plus' | 'gold' | 'platinum';
export type Role = 'user' | 'admin' | 'moderator';
export const LIMITS: Record<Plan, { likesPerDay: number; superLikesPerDay: number; newConversationsPerDay: number; whoLikedMe: boolean; undo: boolean }> = {
  free: { likesPerDay: 30, superLikesPerDay: 0, newConversationsPerDay: 10, whoLikedMe: false, undo: false },
  plus: { likesPerDay: Infinity, superLikesPerDay: 1, newConversationsPerDay: Infinity, whoLikedMe: false, undo: true },
  gold: { likesPerDay: Infinity, superLikesPerDay: 5, newConversationsPerDay: Infinity, whoLikedMe: true, undo: true },
  platinum: { likesPerDay: Infinity, superLikesPerDay: 10, newConversationsPerDay: Infinity, whoLikedMe: true, undo: true },
};

export interface User { id: string; email: string; passwordHash: string; dob: string; plan: Plan; role: Role; isDemo: boolean; banned: boolean; shadowBanned: boolean; createdAt: string; deletedAt?: string }
export interface Profile { userId: string; displayName: string; gender: string; orientation?: string; seeking: string[]; bio: string; city: string; interests: string[]; photos: string[]; verifiedPhone: boolean; verifiedPhoto: boolean; incognito: boolean; prompts?: {q:string;a:string}[]; languages?: string[]; heightCm?: number; education?: string; intent?: string; showMe?: string; hideFromStraightMen?: boolean; messageFirst?: string }
export interface Swipe { swiperId: string; targetId: string; kind: 'like' | 'pass' | 'superlike'; createdAt: string }
export interface Match { id: string; aId: string; bId: string; createdAt: string; unmatchedBy?: string }
export interface Message { id: string; conversationId: string; senderId: string; body: string; createdAt: string; readAt?: string }
export interface Report { id: string; reporterId: string; reportedId: string; reason: string; details?: string; status: 'open' | 'resolved' | 'dismissed'; createdAt: string; resolvedBy?: string }
export interface Audit { id: string; adminId: string; action: string; target?: string; createdAt: string }
export interface PhotoRec { id: string; userId: string; url: string; mime: string; bytes: number; status: 'pending'|'approved'|'rejected'; reasons: string[]; createdAt: string; reviewedBy?: string }
export interface OtpRec { id: string; channel: 'email'|'sms'; destination: string; codeHash: string; purpose: string; expiresAt: string; attempts: number; consumedAt?: string }
export interface Notif { id: string; userId: string; kind: string; title: string; body: string; readAt?: string; createdAt: string }
export interface SubRec { id: string; userId: string; plan: Plan; source: string; status: string; createdAt: string; renewsAt?: string }
export interface PayRec { id: string; userId?: string; provider: string; kind: string; amountUsd?: number; status: string; createdAt: string }
export interface DB { users: User[]; profiles: Profile[]; swipes: Swipe[]; matches: Match[]; messages: Message[]; blocks: { blockerId: string; blockedId: string }[]; reports: Report[]; audit: Audit[];
  photos: PhotoRec[]; otps: OtpRec[]; notifications: Notif[]; pushTokens: {userId:string;token:string;platform:string}[]; subscriptions: SubRec[]; payments: PayRec[];
  waitlist: {id:string;email:string;city:string;createdAt:string}[]; flags: Record<string,boolean>; settings: Record<string,any>; identities: {userId:string;provider:string;subject:string}[] }
export const emptyDB = (): DB => ({ users: [], profiles: [], swipes: [], matches: [], messages: [], blocks: [], reports: [], audit: [], photos: [], otps: [], notifications: [], pushTokens: [], subscriptions: [], payments: [], waitlist: [], flags: { waitlist: true, boosts: false, travelMode: false }, settings: {}, identities: [] });

export class ApiError extends Error { status: number; code: string; constructor(status: number, code: string, msg?: string) { super(msg ?? code); this.status = status; this.code = code; } }
const err = (s: number, c: string, m?: string) => new ApiError(s, c, m);

// ---- password hashing (scrypt; swap for Argon2id in prod) ----
export function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(pw, salt, 64).toString('hex')}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  const [, salt, hash] = stored.split('$');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex'); const b = scryptSync(pw, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}
// ---- JWT HS256 ----
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
export function signJwt(payload: object, secret: string, ttlSec = 7 * 24 * 3600): string {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec })}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
export function verifyJwt(token: string, secret: string): { sub: string; role: Role } {
  const [h, p, sig] = token.split('.');
  if (!h || !p || !sig) throw err(401, 'invalid_token');
  const expect = createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
  if (sig.length !== expect.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) throw err(401, 'invalid_token');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (!payload.sub || payload.exp < Date.now() / 1000) throw err(401, 'token_expired');
  return payload;
}

export interface Store { load(): DB; save(db: DB): void }
export class MemoryStore implements Store { private db: DB; constructor(db: DB = emptyDB()) { this.db = db; } load() { return this.db; } save(db: DB) { this.db = db; } }
export class JsonStore implements Store {
  private file: string; constructor(file: string) { this.file = file; }
  load(): DB { if (!existsSync(this.file)) return emptyDB(); try { return { ...emptyDB(), ...JSON.parse(readFileSync(this.file, 'utf8')) }; } catch { return emptyDB(); } }
  save(db: DB) { mkdirSync(dirname(this.file), { recursive: true }); const tmp = `${this.file}.tmp`; writeFileSync(tmp, JSON.stringify(db, null, 2)); renameSync(tmp, this.file); }
}

const today = () => new Date().toISOString().slice(0, 10);
const ageOf = (dob: string) => { const d = new Date(dob), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a; };
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export class Imivela {
  db: DB; private store: Store; private secret: string; events = new EventEmitter();
  private loginFails = new Map<string, number[]>();
  messaging = new Messaging(); payments = new Payments(); push = new Push(); storage = new LocalPhotoStorage();
  constructor(store: Store, secret = process.env.JWT_SECRET ?? 'dev-only-change-me') { this.store = store; this.db = { ...emptyDB(), ...store.load() }; this.secret = secret; }
  private save() { this.store.save(this.db); }
  private user(id: string) { const u = this.db.users.find(x => x.id === id && !x.deletedAt); if (!u) throw err(404, 'user_not_found'); return u; }
  private profileOf(id: string) { return this.db.profiles.find(p => p.userId === id); }
  publicProfile(u: User) {
    const p = this.profileOf(u.id);
    return { id: u.id, age: ageOf(u.dob), plan: u.plan, isDemo: u.isDemo, demoLabel: u.isDemo ? 'Demo profile — not a real person' : undefined,
      displayName: p?.displayName ?? 'Member', gender: p?.gender ?? '', orientation: p?.orientation, seeking: p?.seeking ?? [], bio: p?.bio ?? '', city: p?.city ?? '',
      interests: p?.interests ?? [], photos: [...(p?.photos ?? []), ...this.db.photos.filter(x => x.userId === u.id && x.status === 'approved').map(x => x.url)], prompts: p?.prompts ?? [], languages: p?.languages ?? [], intent: p?.intent, verifiedPhone: !!p?.verifiedPhone, verifiedPhoto: !!p?.verifiedPhoto };
  }
  private authUser(token?: string) { if (!token) throw err(401, 'auth_required'); const { sub } = verifyJwt(token, this.secret); const u = this.user(sub); if (u.banned) throw err(403, 'account_banned'); return u; }
  private adminUser(token?: string) { const u = this.authUser(token); if (u.role !== 'admin' && u.role !== 'moderator') throw err(403, 'admin_required'); return u; }
  private issue(u: User) { return { token: signJwt({ sub: u.id, role: u.role }, this.secret), user: { id: u.id, email: u.email, plan: u.plan, role: u.role }, profile: this.publicProfile(u) }; }

  register(input: { email: string; password: string; dob: string; displayName: string; gender: string; city?: string }) {
    const email = (input.email ?? '').trim().toLowerCase();
    if (!emailOk(email)) throw err(400, 'invalid_email');
    if (!input.password || input.password.length < 10) throw err(400, 'password_too_short', 'Password must be at least 10 characters');
    if (!input.dob || isNaN(Date.parse(input.dob))) throw err(400, 'invalid_dob');
    if (ageOf(input.dob) < 18) throw err(403, 'must_be_18_plus');
    if (!input.displayName?.trim() || !input.gender?.trim()) throw err(400, 'profile_required');
    if (this.db.users.some(u => u.email === email && !u.deletedAt)) throw err(409, 'email_taken');
    const u: User = { id: randomUUID(), email, passwordHash: hashPassword(input.password), dob: input.dob, plan: 'free', role: 'user', isDemo: false, banned: false, shadowBanned: false, createdAt: new Date().toISOString() };
    this.db.users.push(u);
    this.db.profiles.push({ userId: u.id, displayName: input.displayName.trim().slice(0, 60), gender: input.gender, seeking: [], bio: '', city: input.city ?? '', interests: [], photos: [], verifiedPhone: false, verifiedPhoto: false, incognito: false });
    this.save(); return this.issue(u);
  }
  login(input: { email: string; password: string }) {
    const email = (input.email ?? '').trim().toLowerCase();
    const fails = (this.loginFails.get(email) ?? []).filter(t => Date.now() - t < 15 * 60_000);
    if (fails.length >= 10) throw err(429, 'too_many_attempts');
    const u = this.db.users.find(x => x.email === email && !x.deletedAt);
    if (!u || !verifyPassword(input.password ?? '', u.passwordHash)) { fails.push(Date.now()); this.loginFails.set(email, fails); throw err(401, 'invalid_credentials'); }
    if (u.banned) throw err(403, 'account_banned');
    this.loginFails.delete(email); return this.issue(u);
  }
  me(token?: string) { const u = this.authUser(token); return { user: { id: u.id, email: u.email, plan: u.plan, role: u.role }, profile: this.publicProfile(u), limits: this.usage(u) }; }
  deleteAccount(token?: string) { const u = this.authUser(token); u.deletedAt = new Date().toISOString(); u.email = `deleted-${u.id}@imivela.invalid`; u.passwordHash = ''; this.save(); return { deleted: true }; }

  updateProfile(token: string | undefined, patch: Partial<Profile>) {
    const u = this.authUser(token); let p = this.profileOf(u.id);
    if (!p) { p = { userId: u.id, displayName: 'Member', gender: '', seeking: [], bio: '', city: '', interests: [], photos: [], verifiedPhone: false, verifiedPhoto: false, incognito: false }; this.db.profiles.push(p); }
    if (patch.photos && (patch.photos.length > 9 || patch.photos.some(x => !/^https:\/\//.test(x)))) throw err(400, 'invalid_photos', 'Max 9 photos, https URLs only (upload storage not configured yet)');
    if (patch.bio && patch.bio.length > 500) throw err(400, 'bio_too_long');
    Object.assign(p, { displayName: patch.displayName ?? p.displayName, gender: patch.gender ?? p.gender, orientation: patch.orientation ?? p.orientation,
      seeking: patch.seeking ?? p.seeking, bio: patch.bio ?? p.bio, city: patch.city ?? p.city, interests: (patch.interests ?? p.interests).slice(0, 20),
      photos: patch.photos ?? p.photos, incognito: patch.incognito ?? p.incognito, prompts: patch.prompts ?? p.prompts, languages: patch.languages ?? p.languages, heightCm: patch.heightCm ?? p.heightCm, education: patch.education ?? p.education, intent: patch.intent ?? p.intent, hideFromStraightMen: patch.hideFromStraightMen ?? p.hideFromStraightMen, messageFirst: patch.messageFirst ?? p.messageFirst });
    this.save(); return this.publicProfile(u);
  }

  usage(u: User) {
    const t = today();
    const likes = this.db.swipes.filter(s => s.swiperId === u.id && s.kind !== 'pass' && s.createdAt.startsWith(t)).length;
    const superLikes = this.db.swipes.filter(s => s.swiperId === u.id && s.kind === 'superlike' && s.createdAt.startsWith(t)).length;
    const firstMsgs = this.db.messages.filter(m => m.senderId === u.id && m.createdAt.startsWith(t) &&
      !this.db.messages.some(x => x.conversationId === m.conversationId && x.senderId === u.id && x.createdAt < m.createdAt)).length;
    const L = LIMITS[u.plan];
    return { plan: u.plan, likesToday: likes, likesLimit: L.likesPerDay === Infinity ? null : L.likesPerDay,
      superLikesToday: superLikes, superLikesLimit: L.superLikesPerDay, newConversationsToday: firstMsgs,
      newConversationsLimit: L.newConversationsPerDay === Infinity ? null : L.newConversationsPerDay, whoLikedMe: L.whoLikedMe };
  }

  deck(token: string | undefined, opts: { city?: string; minAge?: number; maxAge?: number; limit?: number } = {}) {
    const me = this.authUser(token);
    const swiped = new Set(this.db.swipes.filter(s => s.swiperId === me.id).map(s => s.targetId));
    const blocked = new Set([...this.db.blocks.filter(b => b.blockerId === me.id).map(b => b.blockedId), ...this.db.blocks.filter(b => b.blockedId === me.id).map(b => b.blockerId)]);
    const myProfile = this.profileOf(me.id);
    const out = this.db.users.filter(u => u.id !== me.id && u.role === 'user' && !u.deletedAt && !u.banned && !u.shadowBanned && !swiped.has(u.id) && !blocked.has(u.id))
      .filter(u => { const p = this.profileOf(u.id); if (p?.incognito && !this.db.swipes.some(s => s.swiperId === u.id && s.targetId === me.id && s.kind !== 'pass')) return false;
        if (opts.city && p?.city?.toLowerCase() !== opts.city.toLowerCase()) return false;
        const a = ageOf(u.dob); if (opts.minAge && a < opts.minAge) return false; if (opts.maxAge && a > opts.maxAge) return false;
        if (myProfile?.seeking?.length && p && !myProfile.seeking.includes(p.gender)) return false; return true; })
      // verified first, real users before demo
      .sort((a, b) => Number(a.isDemo) - Number(b.isDemo) || Number(!!this.profileOf(b.id)?.verifiedPhoto) - Number(!!this.profileOf(a.id)?.verifiedPhoto))
      .slice(0, Math.min(opts.limit ?? 20, 50)).map(u => this.publicProfile(u));
    return { profiles: out, usage: this.usage(me) };
  }

  swipe(token: string | undefined, targetId: string, kind: 'like' | 'pass' | 'superlike') {
    const me = this.authUser(token); const target = this.user(targetId);
    if (target.id === me.id) throw err(400, 'cannot_swipe_self');
    if (this.db.blocks.some(b => (b.blockerId === me.id && b.blockedId === targetId) || (b.blockerId === targetId && b.blockedId === me.id))) throw err(403, 'blocked');
    if (this.db.swipes.some(s => s.swiperId === me.id && s.targetId === targetId)) throw err(409, 'already_swiped');
    const L = LIMITS[me.plan]; const use = this.usage(me);
    if (kind === 'like' && use.likesToday >= L.likesPerDay) throw err(402, 'daily_like_limit', 'Free daily like limit reached — upgrade to Plus for unlimited likes');
    if (kind === 'superlike') { if (L.superLikesPerDay === 0) throw err(402, 'superlike_requires_upgrade'); if (use.superLikesToday >= L.superLikesPerDay) throw err(402, 'daily_superlike_limit'); }
    this.db.swipes.push({ swiperId: me.id, targetId, kind, createdAt: new Date().toISOString() });
    let match: Match | undefined;
    if (kind !== 'pass' && !target.isDemo && !me.isDemo &&
        this.db.swipes.some(s => s.swiperId === targetId && s.targetId === me.id && s.kind !== 'pass')) {
      const [aId, bId] = [me.id, targetId].sort();
      match = this.db.matches.find(m => m.aId === aId && m.bId === bId && !m.unmatchedBy) ?? { id: randomUUID(), aId, bId, createdAt: new Date().toISOString() };
      if (!this.db.matches.includes(match)) { this.db.matches.push(match); this.events.emit('match', { matchId: match.id, userIds: [aId, bId] }); }
    }
    this.save();
    return { swiped: kind, demo: target.isDemo, match: match ? { id: match.id, with: this.publicProfile(target) } : null, usage: this.usage(me) };
  }
  undoSwipe(token?: string) {
    const me = this.authUser(token);
    if (!LIMITS[me.plan].undo) throw err(402, 'undo_requires_upgrade');
    const mine = this.db.swipes.filter(s => s.swiperId === me.id); const last = mine[mine.length - 1];
    if (!last) throw err(404, 'nothing_to_undo');
    this.db.swipes = this.db.swipes.filter(s => s !== last); this.save(); return { undone: last.targetId };
  }
  whoLikedMe(token?: string) {
    const me = this.authUser(token);
    const likers = this.db.swipes.filter(s => s.targetId === me.id && s.kind !== 'pass' && !this.db.swipes.some(x => x.swiperId === me.id && x.targetId === s.swiperId));
    if (!LIMITS[me.plan].whoLikedMe) return { count: likers.length, profiles: [], blurred: true, upgrade: 'gold' };
    return { count: likers.length, blurred: false, profiles: likers.map(s => this.publicProfile(this.user(s.swiperId))) };
  }

  private matchFor(me: User, matchId: string) {
    const m = this.db.matches.find(x => x.id === matchId && (x.aId === me.id || x.bId === me.id));
    if (!m || m.unmatchedBy) throw err(404, 'match_not_found'); return m;
  }
  matches(token?: string) {
    const me = this.authUser(token);
    return this.db.matches.filter(m => (m.aId === me.id || m.bId === me.id) && !m.unmatchedBy).map(m => {
      const other = this.user(m.aId === me.id ? m.bId : m.aId);
      const msgs = this.db.messages.filter(x => x.conversationId === m.id);
      return { id: m.id, with: this.publicProfile(other), createdAt: m.createdAt, lastMessage: msgs[msgs.length - 1] ?? null,
        unread: msgs.filter(x => x.senderId !== me.id && !x.readAt).length };
    });
  }
  messages(token: string | undefined, matchId: string) {
    const me = this.authUser(token); this.matchFor(me, matchId);
    const msgs = this.db.messages.filter(m => m.conversationId === matchId);
    msgs.forEach(m => { if (m.senderId !== me.id && !m.readAt) m.readAt = new Date().toISOString(); });
    this.save(); return msgs;
  }
  sendMessage(token: string | undefined, matchId: string, body: string) {
    const me = this.authUser(token); const m = this.matchFor(me, matchId);
    const otherId = m.aId === me.id ? m.bId : m.aId; const other = this.user(otherId);
    if (other.isDemo) throw err(403, 'demo_not_messageable');
    if (this.db.blocks.some(b => b.blockerId === otherId && b.blockedId === me.id)) throw err(403, 'blocked');
    const text = (body ?? '').trim(); if (!text || text.length > 2000) throw err(400, 'invalid_message');
    const isFirstMine = !this.db.messages.some(x => x.conversationId === matchId && x.senderId === me.id);
    if (isFirstMine && this.usage(me).newConversationsToday >= LIMITS[me.plan].newConversationsPerDay)
      throw err(402, 'daily_conversation_limit', 'Free daily new-conversation limit reached');
    const verdict = moderateText(text); if (verdict.action === 'block') throw err(400, 'message_blocked_moderation');
    const msg: Message = { id: randomUUID(), conversationId: matchId, senderId: me.id, body: text, createdAt: new Date().toISOString() };
    if (verdict.action === 'review') this.db.reports.push({ id: randomUUID(), reporterId: me.id, reportedId: me.id, reason: 'ai_text_review:' + verdict.reasons.join(','), details: text.slice(0,200), status: 'open', createdAt: new Date().toISOString() });
    this.notify(otherId, 'message', 'New message', 'You have a new message on Imivela');
    this.db.messages.push(msg); this.save();
    this.events.emit('message', { matchId, message: msg, toUserId: otherId });
    return msg;
  }
  unmatch(token: string | undefined, matchId: string) { const me = this.authUser(token); const m = this.matchFor(me, matchId); m.unmatchedBy = me.id; this.save(); return { unmatched: true }; }
  block(token: string | undefined, targetId: string) {
    const me = this.authUser(token); this.user(targetId);
    if (!this.db.blocks.some(b => b.blockerId === me.id && b.blockedId === targetId)) this.db.blocks.push({ blockerId: me.id, blockedId: targetId });
    this.db.matches.forEach(m => { if ((m.aId === me.id && m.bId === targetId) || (m.bId === me.id && m.aId === targetId)) m.unmatchedBy = me.id; });
    this.save(); return { blocked: true };
  }
  report(token: string | undefined, targetId: string, reason: string, details?: string) {
    const me = this.authUser(token); this.user(targetId);
    if (!reason?.trim()) throw err(400, 'reason_required');
    const r: Report = { id: randomUUID(), reporterId: me.id, reportedId: targetId, reason: reason.slice(0, 120), details: details?.slice(0, 1000), status: 'open', createdAt: new Date().toISOString() };
    this.db.reports.push(r); this.save(); return { reported: true, id: r.id };
  }
  entitlements(token?: string) { const me = this.authUser(token); return { plan: me.plan, usage: this.usage(me),
    plans: [{ id: 'free', priceUsd: 0 }, { id: 'plus', priceUsd: 9.99 }, { id: 'gold', priceUsd: 19.99 }, { id: 'platinum', priceUsd: 29.99 }],
    checkout: 'not_configured', note: 'Payments need Omar accounts: RevenueCat (Apple/Google IAP) + Stripe/PayPal (web). No fake purchases.' }; }

  // ---- admin ----
  private audit(admin: User, action: string, target?: string) { this.db.audit.push({ id: randomUUID(), adminId: admin.id, action, target, createdAt: new Date().toISOString() }); }
  adminDashboard(token?: string) { this.adminUser(token); const real = this.db.users.filter(u => !u.isDemo && !u.deletedAt);
    return { users: real.length, demoProfiles: this.db.users.filter(u => u.isDemo).length, matches: this.db.matches.length,
      messages: this.db.messages.length, reportsOpen: this.db.reports.filter(r => r.status === 'open').length,
      paidUsers: real.filter(u => u.plan !== 'free').length, revenueUsd: null, note: 'Revenue appears after payment accounts are connected.' }; }
  adminUsers(token?: string) { this.adminUser(token); return this.db.users.filter(u => !u.deletedAt).map(u => ({ ...this.publicProfile(u), email: u.email, role: u.role, banned: u.banned, shadowBanned: u.shadowBanned, createdAt: u.createdAt })); }
  adminReports(token?: string) { this.adminUser(token); return this.db.reports; }
  adminResolveReport(token: string | undefined, id: string, status: 'resolved' | 'dismissed') {
    const admin = this.adminUser(token); const r = this.db.reports.find(x => x.id === id); if (!r) throw err(404, 'report_not_found');
    r.status = status; r.resolvedBy = admin.id; this.audit(admin, `report_${status}`, id); this.save(); return r; }
  adminSetBan(token: string | undefined, userId: string, banned: boolean, shadow = false) {
    const admin = this.adminUser(token); const u = this.user(userId);
    if (shadow) u.shadowBanned = banned; else u.banned = banned;
    this.audit(admin, shadow ? (banned ? 'shadow_ban' : 'unshadow_ban') : (banned ? 'ban' : 'unban'), userId); this.save();
    return { id: userId, banned: u.banned, shadowBanned: u.shadowBanned }; }
  adminSetPlan(token: string | undefined, userId: string, plan: Plan) {
    const admin = this.adminUser(token); const u = this.user(userId); u.plan = plan;
    this.audit(admin, `set_plan_${plan}`, userId); this.save(); return { id: userId, plan }; }
  adminAudit(token?: string) { this.adminUser(token); return this.db.audit.slice(-200).reverse(); }

  // ---- phase 3: notifications / push / waitlist / settings ----
  notify(userId: string, kind: string, title: string, body: string) {
    this.db.notifications.push({ id: randomUUID(), userId, kind, title, body, createdAt: new Date().toISOString() });
    const tokens = this.db.pushTokens.filter(x => x.userId === userId).map(x => x.token);
    if (tokens.length) void this.push.send(tokens, title, body);
  }
  notifications(token?: string) { const me = this.authUser(token); return this.db.notifications.filter(n => n.userId === me.id).slice(-100).reverse(); }
  markNotificationsRead(token?: string) { const me = this.authUser(token); this.db.notifications.forEach(n => { if (n.userId === me.id && !n.readAt) n.readAt = new Date().toISOString(); }); this.save(); return { ok: true }; }
  registerPushToken(token: string | undefined, pushToken: string, platform = 'expo') {
    const me = this.authUser(token); if (!pushToken) throw err(400, 'token_required');
    if (!this.db.pushTokens.some(x => x.token === pushToken)) this.db.pushTokens.push({ userId: me.id, token: pushToken, platform });
    this.save(); return { registered: true, pushState: this.push.state() };
  }
  joinWaitlist(email: string, city = '') {
    const e = (email ?? '').trim().toLowerCase(); if (!emailOk(e)) throw err(400, 'invalid_email');
    if (this.db.flags.waitlist === false) throw err(403, 'waitlist_closed');
    if (!this.db.waitlist.some(w => w.email === e)) { this.db.waitlist.push({ id: randomUUID(), email: e, city: city.slice(0, 80), createdAt: new Date().toISOString() }); this.save(); }
    this.messaging.sendEmail(e, 'Imivela waitlist', 'You are on the Imivela waitlist. Adults 18+ only.');
    return { joined: true, position: this.db.waitlist.findIndex(w => w.email === e) + 1, emailState: this.messaging.emailState() };
  }
  mySettings(token?: string) { const me = this.authUser(token); return { settings: this.db.settings[me.id] ?? { locale: 'en', discoverable: true, emailNotifications: true, pushNotifications: true }, providers: providerStates() }; }
  updateSettings(token: string | undefined, patch: Record<string, any>) {
    const me = this.authUser(token);
    const allowed = ['locale', 'discoverable', 'emailNotifications', 'pushNotifications', 'distanceKm', 'ageMin', 'ageMax'];
    const cur = { ...(this.db.settings[me.id] ?? {}) };
    for (const k of allowed) if (k in patch) cur[k] = patch[k];
    if (cur.locale && !['en', 'fr', 'ar'].includes(cur.locale)) throw err(400, 'invalid_locale');
    this.db.settings[me.id] = cur; this.save(); return { settings: cur };
  }
  onboarding(token?: string) {
    const me = this.authUser(token); const p = this.profileOf(me.id);
    const steps = { account: true, profile: !!(p?.displayName && p?.gender && p?.city), bio: !!p?.bio,
      seeking: !!(p?.seeking?.length), photos: (p?.photos?.length ?? 0) + this.db.photos.filter(x => x.userId === me.id && x.status === 'approved').length >= 1,
      phoneVerified: !!p?.verifiedPhone };
    const done = Object.values(steps).filter(Boolean).length;
    return { steps, percent: Math.round(done / Object.keys(steps).length * 100), profile: this.publicProfile(me) };
  }
  exportMyData(token?: string) { const me = this.authUser(token);
    return { user: { id: me.id, email: me.email, plan: me.plan, createdAt: me.createdAt }, profile: this.publicProfile(me),
      swipes: this.db.swipes.filter(x => x.swiperId === me.id), matches: this.matches(token),
      messages: this.db.messages.filter(m => m.senderId === me.id), photos: this.db.photos.filter(x => x.userId === me.id) }; }

  // ---- phase 3: photos upload + moderation queue ----
  uploadPhoto(token: string | undefined, data: Buffer) {
    const me = this.authUser(token);
    const sniff = sniffImage(data); if (!sniff) throw err(400, 'invalid_image', 'JPEG, PNG or WebP only');
    const verdict = moderateImageMeta(sniff.mime, data.length);
    if (verdict.action === 'block') throw err(400, 'image_rejected', verdict.reasons.join(','));
    const mine = this.db.photos.filter(x => x.userId === me.id && x.status !== 'rejected');
    if (mine.length >= 9) throw err(400, 'photo_limit', 'Max 9 photos');
    const id = randomUUID(); const url = this.storage.put(id, sniff.ext, data);
    const rec: PhotoRec = { id, userId: me.id, url, mime: sniff.mime, bytes: data.length, status: 'pending', reasons: verdict.reasons, createdAt: new Date().toISOString() };
    this.db.photos.push(rec); this.save();
    return { photo: rec, moderation: verdict, note: 'Photo is pending moderation and not public until approved.' };
  }
  myPhotos(token?: string) { const me = this.authUser(token); return this.db.photos.filter(x => x.userId === me.id); }
  deletePhoto(token: string | undefined, id: string) {
    const me = this.authUser(token); const rec = this.db.photos.find(x => x.id === id && x.userId === me.id);
    if (!rec) throw err(404, 'photo_not_found'); this.storage.remove(rec.url);
    this.db.photos = this.db.photos.filter(x => x.id !== id); this.save(); return { deleted: true };
  }
  adminModerationQueue(token?: string) { this.adminUser(token); return this.db.photos.filter(x => x.status === 'pending'); }
  adminReviewPhoto(token: string | undefined, id: string, approve: boolean) {
    const admin = this.adminUser(token); const rec = this.db.photos.find(x => x.id === id);
    if (!rec) throw err(404, 'photo_not_found');
    rec.status = approve ? 'approved' : 'rejected'; rec.reviewedBy = admin.id;
    const prof = this.profileOf(rec.userId); if (prof && approve) prof.verifiedPhoto = true;
    this.audit(admin, approve ? 'photo_approve' : 'photo_reject', id);
    this.notify(rec.userId, 'photo', approve ? 'Photo approved' : 'Photo rejected', approve ? 'Your photo is now visible.' : 'Your photo was not approved.');
    this.save(); return rec;
  }

  // ---- phase 3: OTP / password reset / provider auth (honest states) ----
  requestOtp(channel: 'email' | 'sms', destination: string, purpose = 'login') {
    const dest = (destination ?? '').trim().toLowerCase();
    if (channel === 'email' && !emailOk(dest)) throw err(400, 'invalid_email');
    if (channel === 'sms' && !/^\+?[0-9 ]{7,16}$/.test(dest)) throw err(400, 'invalid_phone');
    const code = newOtpCode();
    this.db.otps = this.db.otps.filter(o => !(o.destination === dest && o.purpose === purpose && !o.consumedAt));
    this.db.otps.push({ id: randomUUID(), channel, destination: dest, codeHash: hashCode(code, this.secret), purpose, expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), attempts: 0 });
    this.save();
    const item = channel === 'email'
      ? this.messaging.sendEmail(dest, 'Your Imivela code', `Your Imivela code is ${code}. It expires in 10 minutes.`)
      : this.messaging.sendSms(dest, `Imivela code: ${code}`);
    const dev = process.env.OTP_DEV_RETURN === '1' || process.env.NODE_ENV === 'test';
    return { sent: item.delivered, provider: item.provider, channel, ...(dev ? { devCode: code } : {}),
      note: item.delivered ? 'Code sent.' : 'Code recorded in local outbox; connect email/Twilio account for real delivery.' };
  }
  verifyOtp(channel: 'email' | 'sms', destination: string, code: string, purpose = 'login') {
    const dest = (destination ?? '').trim().toLowerCase();
    const rec = this.db.otps.find(o => o.channel === channel && o.destination === dest && o.purpose === purpose && !o.consumedAt);
    if (!rec || rec.expiresAt < new Date().toISOString()) throw err(400, 'otp_expired');
    if (++rec.attempts > 5) throw err(429, 'otp_too_many_attempts');
    if (hashCode(code ?? '', this.secret) !== rec.codeHash) { this.save(); throw err(401, 'otp_invalid'); }
    rec.consumedAt = new Date().toISOString();
    let user = this.db.users.find(u => u.email === dest && !u.deletedAt);
    if (channel === 'email' && purpose === 'login' && user) { this.save(); return { verified: true, ...this.issue(user) }; }
    if (channel === 'sms' && user) { const p = this.profileOf(user.id); if (p) p.verifiedPhone = true; }
    this.save(); return { verified: true, needsRegistration: !user };
  }
  requestPasswordReset(email: string) { return this.requestOtp('email', email, 'password_reset'); }
  resetPassword(email: string, code: string, newPassword: string) {
    if (!newPassword || newPassword.length < 10) throw err(400, 'password_too_short');
    this.verifyOtp('email', email, code, 'password_reset');
    const u = this.db.users.find(x => x.email === email.trim().toLowerCase() && !x.deletedAt);
    if (!u) throw err(404, 'user_not_found'); u.passwordHash = hashPassword(newPassword); this.save();
    return { reset: true };
  }
  providerAuth(provider: string) {
    const states: Record<string, string> = providerStates() as any;
    return { provider, state: states[provider] ?? 'needs_account', authUrl: null,
      note: `${provider} login needs Omar's developer account (client id/secret + redirect URI). Email+password and OTP structure are live locally.` };
  }

  // ---- phase 3: payments checkout + webhooks -> entitlements ----
  checkout(token: string | undefined, plan: string, via = 'stripe') {
    const me = this.authUser(token);
    if (!['plus', 'gold', 'platinum'].includes(plan)) throw err(400, 'invalid_plan');
    return { ...this.payments.checkout(plan, via), userId: me.id };
  }
  private applyEntitlement(userId: string | undefined, plan: string | undefined, source: string, kind: string) {
    this.db.payments.push({ id: randomUUID(), userId, provider: source, kind, status: 'webhook_received', createdAt: new Date().toISOString() });
    const u = userId ? this.db.users.find(x => x.id === userId && !x.deletedAt) : undefined;
    if (u && plan && ['plus', 'gold', 'platinum', 'free'].includes(plan)) {
      u.plan = plan as Plan;
      this.db.subscriptions.push({ id: randomUUID(), userId: u.id, plan: u.plan, source, status: 'active', createdAt: new Date().toISOString() });
      this.notify(u.id, 'subscription', 'Plan updated', `Your plan is now ${plan}.`);
    }
    this.save(); return { applied: !!u, plan: u?.plan };
  }
  stripeWebhook(rawBody: string, sig: string) {
    const r = this.payments.verifyStripe(rawBody, sig);
    if (!r.ok) throw err(r.state === 'bad_signature' ? 400 : 501, r.state);
    const plan = /deleted|canceled/.test(r.kind ?? '') ? 'free' : r.plan;
    return { received: true, ...this.applyEntitlement(r.userId, plan, 'stripe', r.kind ?? '') };
  }
  paypalWebhook(rawBody: string, headers: Record<string, string>) {
    const r = this.payments.verifyPayPal(rawBody, headers);
    if (!r.ok) throw err(r.state === 'bad_signature' ? 400 : 501, r.state);
    return { received: true, ...this.applyEntitlement(r.userId, r.plan, 'paypal', r.kind ?? '') };
  }
  revenueCatWebhook(rawBody: string, auth: string) {
    const r = this.payments.verifyRevenueCat(rawBody, auth);
    if (!r.ok) throw err(r.state === 'bad_signature' ? 400 : 501, r.state);
    const plan = /EXPIRATION|CANCELLATION/.test(r.kind ?? '') ? 'free' : r.plan;
    return { received: true, ...this.applyEntitlement(r.userId, plan, 'revenuecat', r.kind ?? '') };
  }

  // ---- phase 3: admin full ----
  adminSearchUsers(token: string | undefined, q = '') { this.adminUser(token);
    const needle = q.toLowerCase();
    return this.adminUsers(token).filter(u => !needle || u.email.includes(needle) || u.displayName.toLowerCase().includes(needle) || u.city.toLowerCase().includes(needle)); }
  adminFlags(token?: string) { this.adminUser(token); return this.db.flags; }
  adminSetFlag(token: string | undefined, key: string, enabled: boolean) {
    const admin = this.adminUser(token); this.db.flags[key] = !!enabled; this.audit(admin, `flag_${key}_${enabled}`); this.save(); return this.db.flags; }
  adminPayments(token?: string) { this.adminUser(token); return { subscriptions: this.db.subscriptions, payments: this.db.payments, providers: providerStates() }; }
  adminWaitlist(token?: string) { this.adminUser(token); return this.db.waitlist; }
  adminBroadcast(token: string | undefined, title: string, body: string) {
    const admin = this.adminUser(token); if (!title?.trim() || !body?.trim()) throw err(400, 'title_body_required');
    const real = this.db.users.filter(u => !u.isDemo && !u.deletedAt && u.role === 'user');
    real.forEach(u => this.notify(u.id, 'broadcast', title.slice(0, 120), body.slice(0, 500)));
    this.audit(admin, 'broadcast', String(real.length)); this.save();
    return { sentInApp: real.length, pushState: this.push.state() };
  }
  providers() { return providerStates(); }


  seedDemo() {
    if (this.db.users.some(u => u.isDemo)) return { seeded: 0 };
    const demo = [
      ['Demo · Maya', '1997-04-12', 'woman', 'London', 'Demo profile for preview only. Not a real person.', ['art', 'travel']],
      ['Demo · Alex', '1995-09-03', 'non-binary', 'Manchester', 'Demo profile for preview only. Not a real person.', ['music', 'hiking']],
      ['Demo · Noor', '1999-01-25', 'woman', 'London', 'Demo profile for preview only. Not a real person.', ['books', 'cinema']],
    ] as const;
    for (const [name, dob, gender, city, bio, interests] of demo) {
      const u: User = { id: randomUUID(), email: `demo-${name.split(' ')[2].toLowerCase()}@imivela.invalid`, passwordHash: '', dob, plan: 'free', role: 'user', isDemo: true, banned: false, shadowBanned: false, createdAt: new Date().toISOString() };
      this.db.users.push(u);
      this.db.profiles.push({ userId: u.id, displayName: name, gender, seeking: [], bio, city, interests: [...interests], photos: [], verifiedPhone: false, verifiedPhoto: false, incognito: false });
    }
    this.save(); return { seeded: demo.length };
  }
  seedAdmin(email: string, password: string) {
    if (this.db.users.some(u => u.email === email)) return { created: false };
    const u: User = { id: randomUUID(), email, passwordHash: hashPassword(password), dob: '1990-01-01', plan: 'platinum', role: 'admin', isDemo: false, banned: false, shadowBanned: false, createdAt: new Date().toISOString() };
    this.db.users.push(u);
    this.db.profiles.push({ userId: u.id, displayName: 'Imivela Admin', gender: '', seeking: [], bio: '', city: '', interests: [], photos: [], verifiedPhone: false, verifiedPhoto: false, incognito: false });
    this.save(); return { created: true };
  }
}
