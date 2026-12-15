'use client';
import { useState } from 'react';
import { Shell, call, getToken, API, input, btn, ghost } from '../lib';
export default function Admin() {
  const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [q, setQ] = useState('');
  const [bTitle, setBTitle] = useState(''); const [bBody, setBBody] = useState('');
  const token = () => getToken();
  async function load() {
    try {
      const [dash, reports, users, moderation, flags, payments, waitlist, audit] = await Promise.all([
        call('/admin/dashboard', token()), call('/admin/reports', token()), call(`/admin/users?q=${encodeURIComponent(q)}`, token()),
        call('/admin/moderation', token()), call('/admin/flags', token()), call('/admin/payments', token()),
        call('/admin/waitlist', token()), call('/admin/audit', token())]);
      setData({ dash, reports, users, moderation, flags, payments, waitlist, audit }); setErr('');
    } catch (e: any) { setErr(`${e.message} — log in with the admin account first (/auth).`); }
  }
  const act = async (fn: () => Promise<any>) => { try { await fn(); load(); } catch (e: any) { setErr(e.message); } };
  return <Shell><h1>Imivela Super Admin</h1>
    <input style={input} placeholder="Search users (email/name/city)" value={q} onChange={e => setQ(e.target.value)} />
    <button style={btn} onClick={load}>Load dashboard</button>
    {err && <p role="alert">{err}</p>}
    {data && <>
      <h2>Dashboard</h2><pre>{JSON.stringify(data.dash, null, 2)}</pre>
      <h2>Photo moderation queue ({data.moderation.length})</h2>
      {data.moderation.map((p: any) => <div key={p.id}>
        <img src={API + p.url} alt="" style={{ maxWidth: 220, borderRadius: 12 }} /> {p.mime} {Math.round(p.bytes / 1024)}KB
        <button style={btn} onClick={() => act(() => call(`/admin/moderation/${p.id}/review`, token(), { approve: true }))}>Approve</button>
        <button style={ghost} onClick={() => act(() => call(`/admin/moderation/${p.id}/review`, token(), { approve: false }))}>Reject</button></div>)}
      <h2>Reports ({data.reports.filter((r: any) => r.status === 'open').length} open)</h2>
      {data.reports.map((r: any) => <div key={r.id}>{r.reason} — {r.status} — {r.details ?? ''}
        {r.status === 'open' && <><button style={btn} onClick={() => act(() => call(`/admin/reports/${r.id}/resolve`, token(), { status: 'resolved' }))}>Resolve</button>
        <button style={ghost} onClick={() => act(() => call(`/admin/reports/${r.id}/resolve`, token(), { status: 'dismissed' }))}>Dismiss</button></>}</div>)}
      <h2>Users ({data.users.length})</h2>
      {data.users.map((u: any) => <div key={u.id}>{u.displayName} — {u.email} — {u.plan}{u.isDemo ? ' — DEMO' : ''}{u.banned ? ' — BANNED' : ''}{u.shadowBanned ? ' — SHADOW' : ''}
        <button style={ghost} onClick={() => act(() => call(`/admin/users/${u.id}/ban`, token(), { banned: !u.banned }))}>{u.banned ? 'Unban' : 'Ban'}</button>
        <button style={ghost} onClick={() => act(() => call(`/admin/users/${u.id}/ban`, token(), { banned: !u.shadowBanned, shadow: true }))}>Shadow</button>
        {['free', 'plus', 'gold', 'platinum'].map(p => <button key={p} style={ghost} onClick={() => act(() => call(`/admin/users/${u.id}/plan`, token(), { plan: p }))}>{p}</button>)}</div>)}
      <h2>Feature flags</h2>
      {Object.entries(data.flags).map(([k, v]: any) => <div key={k}>{k}: {String(v)}
        <button style={ghost} onClick={() => act(() => call(`/admin/flags/${k}`, token(), { enabled: !v }, 'PUT'))}>Toggle</button></div>)}
      <h2>Broadcast (in-app; push when account connected)</h2>
      <input style={input} placeholder="Title" value={bTitle} onChange={e => setBTitle(e.target.value)} />
      <input style={input} placeholder="Body" value={bBody} onChange={e => setBBody(e.target.value)} />
      <button style={btn} onClick={() => act(() => call('/admin/broadcast', token(), { title: bTitle, body: bBody }))}>Send</button>
      <h2>Payments / providers</h2><pre>{JSON.stringify(data.payments, null, 2)}</pre>
      <h2>Waitlist ({data.waitlist.length})</h2><pre>{JSON.stringify(data.waitlist, null, 2)}</pre>
      <h2>Audit log</h2><pre>{JSON.stringify(data.audit.slice(0, 30), null, 2)}</pre>
    </>}</Shell>;
}
