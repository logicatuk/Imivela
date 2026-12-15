'use client';
import { useEffect, useState } from 'react';
import { RequireAuth, call, btn, ghost, useLocale } from '../lib';
export default function Settings() { const [locale, setLocale, tr] = useLocale(); return <RequireAuth>{token => <Inner token={token} tr={tr} locale={locale} setLocale={setLocale} />}</RequireAuth>; }
function Inner({ token, tr, locale, setLocale }: any) {
  const [s, setS] = useState<any>({}); const [notifs, setNotifs] = useState<any[]>([]); const [msg, setMsg] = useState('');
  useEffect(() => { call('/settings', token).then(r => setS(r.settings)); call('/notifications', token).then(setNotifs).catch(() => {}); }, []);
  async function save(patch: any) { const next = { ...s, ...patch }; setS(next); await call('/settings', token, next, 'PUT'); setMsg('✓'); }
  return <><h1>{tr('settings')}</h1>
    <p>{tr('language')}: {(['en', 'fr', 'ar'] as const).map(l => <button key={l} style={{ ...ghost, opacity: locale === l ? 1 : .55 }} onClick={() => { setLocale(l); save({ locale: l }); }}>{l.toUpperCase()}</button>)}</p>
    <label><input type="checkbox" checked={!!s.discoverable} onChange={e => save({ discoverable: e.target.checked })} /> Discoverable</label><br />
    <label><input type="checkbox" checked={!!s.emailNotifications} onChange={e => save({ emailNotifications: e.target.checked })} /> Email notifications</label><br />
    <label><input type="checkbox" checked={!!s.pushNotifications} onChange={e => save({ pushNotifications: e.target.checked })} /> Push notifications</label>
    <h2>{tr('notifications')} ({notifs.filter(n => !n.readAt).length})</h2>
    <ul>{notifs.slice(0, 20).map(n => <li key={n.id}>{n.title} — {n.body}</li>)}</ul>
    <button style={ghost} onClick={async () => { await call('/notifications/read', token, {}); setNotifs(notifs.map(n => ({ ...n, readAt: 'now' }))); }}>Mark read</button>
    <p><button style={ghost} onClick={async () => { const d = await call('/me/export', token); setMsg(JSON.stringify(d).slice(0, 400)); }}>Export my data (GDPR)</button></p>
    <p><button style={btn} onClick={() => { localStorage.removeItem('imivela_token'); location.href = '/'; }}>{tr('logOut')}</button>
    <button style={{ ...btn, background: '#7f1d2d' }} onClick={async () => { if (confirm('Delete account permanently?')) { await call('/auth/me', token, undefined, 'DELETE'); localStorage.removeItem('imivela_token'); location.href = '/'; } }}>{tr('deleteAccount')}</button></p>
    {msg && <p role="status" style={{ wordBreak: 'break-all' }}>{msg}</p>}</>;
}
