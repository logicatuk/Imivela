'use client';
import { useEffect, useState } from 'react';
import { t, dirOf, type Locale, type MsgKey } from '@imivela/shared';
export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export async function call(path: string, token?: string, body?: unknown, method = body ? 'POST' : 'GET') {
  const r = await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message ?? j.error ?? `HTTP ${r.status}`);
  return j;
}
export const getToken = () => (typeof window !== 'undefined' ? localStorage.getItem('imivela_token') ?? '' : '');
export function useLocale(): [Locale, (l: Locale) => void, (k: MsgKey) => string] {
  const [locale, setLocale] = useState<Locale>('en');
  useEffect(() => { const l = localStorage.getItem('imivela_locale'); if (l === 'fr' || l === 'ar' || l === 'en') setLocale(l); }, []);
  const set = (l: Locale) => { setLocale(l); localStorage.setItem('imivela_locale', l); document.documentElement.lang = l; document.documentElement.dir = dirOf(l); };
  return [locale, set, (k) => t(locale, k)];
}
export const input = { display: 'block', width: '100%', margin: '8px 0', padding: 12, borderRadius: 12, border: '1px solid #8B5CF6', background: '#fff', color: '#2A0E2E', boxSizing: 'border-box' } as const;
export const btn = { padding: '12px 22px', borderRadius: 999, border: 0, background: '#FF4D7D', color: 'white', fontWeight: 700, margin: 6, cursor: 'pointer' } as const;
export const ghost = { ...btn, background: '#3D1745', border: '1px solid #8B5CF6' } as const;
export function Nav() {
  const [locale, setLocale, tr] = useLocale();
  const links: [string, MsgKey][] = [['/discover', 'discover'], ['/matches', 'matches'], ['/profile', 'profile'], ['/pricing', 'pricing'], ['/safety', 'safety'], ['/settings', 'settings'], ['/admin', 'admin']];
  return <header style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', padding: '14px 20px', borderBottom: '1px solid #8B5CF655' }}>
    <a href="/" style={{ fontFamily: 'Georgia', fontSize: 30, color: '#FFF7F0', textDecoration: 'none', marginInlineEnd: 16 }}>imivela</a>
    {links.map(([href, k]) => <a key={href} href={href} style={{ color: '#FFB3C6', margin: '0 8px' }}>{tr(k)}</a>)}
    <span style={{ marginInlineStart: 'auto' }}>
      {(['en', 'fr', 'ar'] as Locale[]).map(l => <button key={l} onClick={() => setLocale(l)} style={{ ...ghost, padding: '6px 12px', opacity: locale === l ? 1 : .55 }}>{l.toUpperCase()}</button>)}
    </span>
  </header>;
}
export function Shell({ children }: { children: React.ReactNode }) {
  return <><Nav /><main style={{ padding: 28, maxWidth: 880, margin: 'auto' }}>{children}</main></>;
}
export function ProviderButtons() {
  const [, , tr] = useLocale();
  const [msg, setMsg] = useState('');
  const providers: [string, MsgKey][] = [['apple', 'providerApple'], ['google', 'providerGoogle'], ['microsoft', 'providerMicrosoft'], ['phone', 'providerPhone']];
  return <div>
    {providers.map(([p, k]) => <button key={p} style={ghost} onClick={async () => {
      try { const r = await call(`/auth/provider/${p}`); setMsg(`${p}: ${r.state} — ${tr('needsAccount')}`); }
      catch (e: any) { setMsg(e.message); }
    }}>{tr(k)}</button>)}
    {msg && <p role="status">{msg}</p>}
  </div>;
}
export function RequireAuth({ children }: { children: (token: string) => React.ReactNode }) {
  const [token, setToken] = useState('');
  useEffect(() => { setToken(getToken()); }, []);
  if (!token) return <Shell><p><a href="/auth" style={{ color: '#FF7A59' }}>Log in / Create account →</a></p></Shell>;
  return <Shell>{children(token)}</Shell>;
}
