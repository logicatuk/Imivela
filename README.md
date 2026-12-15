# Imivela
Inclusive adult (18+) dating: Expo mobile + Next.js web/admin + TypeScript API.
Brand: plum #2A0E2E, rose #FF4D7D, violet #8B5CF6, cream #FFF7F0. Logo: brand/logo.svg. Tagline: Love, inclusively.
Full spec: ~/workspace/your_files/imivela-full-spec.md

## Run locally (no purchases/accounts needed)
```bash
npm install --ignore-scripts --no-bin-links   # --no-bin-links avoids sandbox EPERM; plain npm install elsewhere
cp .env.example .env                          # set JWT_SECRET + ADMIN_PASSWORD
SEED_DEMO=1 ADMIN_EMAIL=admin@imivela.local ADMIN_PASSWORD=change-me-admin-password npm run dev:api   # :4000/health
npm run dev:web                               # :3000  (admin: /admin, log in as admin first)
npm run dev:mobile                            # Expo; set EXPO_PUBLIC_API_URL to LAN IP for a real phone
npm test && npm run typecheck && npm run build
```

## Status — Phase 2 local build (2026-12-10, verified)
Real, working locally (zero-dependency API in apps/api/src/core.ts + server.ts,
JSON-file persistence, Prisma schema kept in sync for the Postgres move):
- **Auth:** email+password register/login, scrypt-hashed passwords, HS256 JWT,
  18+ DOB gate, login rate-limit, account deletion. Providers endpoint reports
  Apple/Google/Microsoft/phone as `needs_account` (not faked).
- **Profile:** CRUD (name/gender/orientation/seeking/bio/city/interests/photos
  https-only ≤9/incognito), public profile never exposes email/DOB/coords.
- **Discovery/swipe:** deck excludes self/swiped/blocked/banned/shadow-banned/
  incognito, city+age+seeking filters, verified-first, demo last; like/pass/
  super-like; mutual like creates match + conversation.
- **Messaging:** match list with unread counts, send/read messages, read
  receipts, unmatch; realtime-ready via SSE `GET /events?token=` (match/message
  events) — swap for Socket.IO/Redis at scale.
- **Freemium gates:** free 30 likes/day + 10 new conversations/day, super-like/
  undo/who-liked-me (blurred count) gated by plan; `/entitlements` returns
  `checkout: not_configured` — no fake purchases.
- **Safety:** report + block (block unmatches + hides both ways).
- **Admin:** dashboard (real vs demo counts, open reports), user list, report
  resolve/dismiss, ban/shadow-ban, set plan (for testing), audit log.
  Admin seeded only from ADMIN_EMAIL/ADMIN_PASSWORD env.
- **Seed/demo:** 3 clearly-labelled Demo profiles (`isDemo`, "not a real
  person"), never matchable/messageable, excluded from real-user counts.
- **Web + mobile UI** wired to the API: register/login, deck like/pass/super,
  report/block, profile bio, matches + chat (web), matches list (mobile),
  admin dashboard page. Mobile falls back to labelled demo preview offline.

### Verified 2026-12-10
- `node --test` API suite: **7/7 pass** (auth, profile, match/chat, demo rules,
  freemium limits, block/report/admin, HTTP+SSE end-to-end).
- Typecheck: shared + api + web + mobile all pass.
- Web production build (`next build`, Next 14.2.35 + React 18.3.1 aligned with
  React Native to avoid duplicate-React in monorepo): pass, routes `/`, `/admin`.
- Live smoke: API boot + demo/admin seed + `/health` + register over HTTP: OK.
- Not verified: Prisma validate (engine download blocked by network in sandbox);
  Expo device run; Postgres/Redis path (docker-compose provided, unused locally).

## Status — Phase 3 local build (2026-12-10, verified)
**Full Codex-ready spec (web-first): `~/workspace/your_files/imivela-full-spec.md`** — §19 complete
payments chapter (Stripe web, PayPal, RevenueCat + Apple/Google IAP, Apple Pay/Google Pay, fees,
webhooks, refunds, taxes) and §20 dating-ecosystem benchmark (sourced Match Group 10-K figures,
CAC/LTV ranges, 3 revenue scenarios, marketing plan). Codex ZIP:
`~/workspace/your_files/imivela-codex-plan.zip`.
Everything buildable locally without purchases/accounts/secrets:
- **DB:** docker-compose PostGIS 16 + Redis (healthcheck, volumes, optional full
  api/web profile). Expanded Prisma schema (users/identities/profiles/photos/
  swipes/matches/conversations/messages/blocks/reports/subscriptions/payments/
  notifications/push/OTP/waitlist/settings/audit/flags/app_state) +
  `prisma/migrations/20261210000000_init/migration.sql` + `prisma/seed.ts` +
  `prisma.config.ts` (Prisma 7). Runtime `PostgresStore` (pg, app_state JSONB
  snapshot, write-through) when `DATABASE_URL` set; JSON fallback reported in
  `/health` when unset/unreachable. Per-entity Prisma repositories = next swap.
- **Photos:** binary/base64 upload, magic-byte sniff (JPEG/PNG/WebP, ≤9, ≤8MB),
  local-disk storage + `/uploads/*` serving, moderation queue (pending →
  admin approve/reject; only approved are public), delete. S3 = purchase stage.
- **Auth extras:** email/SMS OTP request+verify (hashed codes, expiry, attempts;
  local outbox, `devCode` only with OTP_DEV_RETURN=1/test — delivery never faked),
  password reset via OTP, provider endpoints honestly `needs_account`.
- **Domain extras:** waitlist, onboarding completeness, settings (locale/
  discoverable/notifications), in-app notifications + push-token registry,
  GDPR export, message text-moderation heuristic → report queue.
- **Payments:** checkout `not_configured` (Stripe/PayPal/RevenueCat);
  signature-verified Stripe (HMAC t/v1 + tolerance) and RevenueCat (shared
  secret) webhooks → entitlements/subscriptions/payments records; PayPal
  signature-ready stub (needs their verify API + account).
- **Abstractions:** push (Expo/FCM/APNs), AI moderation (local heuristic +
  human queue), email/SMS (Resend/SMTP/Twilio), storage (local/S3) — all report
  real state at `GET /providers` + `/health`.
- **Web (10 routes):** landing+waitlist, auth (email/OTP/providers), onboarding
  + photo upload, discover, matches/chat, profile, settings/notifications/
  export/delete, safety, pricing/checkout-not-configured, full admin
  (dashboard, photo moderation, reports, user search/ban/shadow/plan, flags,
  broadcast, payments/providers, waitlist, audit).
- **Mobile parity:** auth+providers, onboarding, deck, matches, chat, profile,
  settings, safety, pricing screens; labelled demo fallback offline.
- **i18n:** shared EN/FR/AR dictionaries (`packages/shared/src/i18n.ts`), locale
  switcher web+mobile, AR RTL (`dir`/I18nManager).

### Verified 2026-12-10 (phase 3)
- Tests **13/13 pass** (7 phase-2 + 6 phase-3: photos/moderation, OTP/reset,
  waitlist/settings/notifications/admin, payment webhook signatures, HTTP
  upload/serve/checkout, **migration SQL + PostgresStore on real Postgres via
  PGlite WASM** — persist + reload verified).
- Typecheck shared+api+web+mobile: pass. Web build: pass, 10 routes.
- Live smoke: API boot, demo/admin seed, `/health` (store+providers), waitlist.
- Not verified: docker compose run (no docker in sandbox), Prisma
  validate/generate (engine CDN ECONNRESET in sandbox — schema/migration
  hand-checked + SQL executed on PGlite instead), Expo device run, real
  provider sends/charges (no accounts — by design).

## Next — Omar purchases/accounts (purchase-only items) (in his name), then Muse wires them
1. Domain (imivela.* — check availability/trademark) + hosting (API/DB/Redis/
   object storage+CDN for photos) + transactional email.
2. Apple Developer ($99/yr) + Google Play ($25) — Sign in with Apple/Google,
   store IAP; Microsoft Entra app registration (free) for Microsoft login.
3. Twilio (phone SMS OTP) — per-message cost.
4. RevenueCat (free to $2.5k/mo tracked) for Apple/Google subscriptions;
   Stripe + PayPal business accounts for web checkout (card/Apple Pay/Google Pay).
5. AI moderation provider (image/text) + legal: terms/privacy, dating/consumer
   compliance, CSAM reporting process in launch country.
Then Muse wires the real credentials into the existing adapters (OIDC, Twilio/
email delivery, S3+CDN, vendor AI moderation, Stripe/PayPal/RevenueCat live
checkout, Expo/FCM/APNs push), per-entity Prisma repositories + Socket.IO/Redis
at scale, and store submission. No rebuild needed — config + keys only.
