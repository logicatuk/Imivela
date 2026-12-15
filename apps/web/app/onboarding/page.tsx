'use client';
import { useEffect, useState } from 'react';
import { RequireAuth, call, API, input, btn, useLocale } from '../lib';
export default function Onboarding() {
  const [, , tr] = useLocale();
  return <RequireAuth>{token => <Inner token={token} tr={tr} />}</RequireAuth>;
}
function Inner({ token, tr }: any) {
  const [state, setState] = useState<any>(null); const [form, setForm] = useState<any>({ bio: '', city: '', seeking: 'woman', interests: '', intent: 'dating' });
  const [msg, setMsg] = useState(''); const [photos, setPhotos] = useState<any[]>([]);
  async function load() { try { setState(await call('/profile/onboarding', token)); setPhotos(await call('/profile/photos', token)); } catch (e: any) { setMsg(e.message); } }
  useEffect(() => { load(); }, []);
  async function save() {
    try { await call('/profile', token, { bio: form.bio, city: form.city, seeking: form.seeking.split(',').map((x: string) => x.trim()).filter(Boolean), interests: form.interests.split(',').map((x: string) => x.trim()).filter(Boolean), intent: form.intent }, 'PUT'); setMsg('✓'); load(); }
    catch (e: any) { setMsg(e.message); }
  }
  async function upload(file: File) {
    const buf = await file.arrayBuffer();
    const r = await fetch(`${API}/profile/photos`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': file.type }, body: buf });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? 'Photo uploaded — pending moderation, not public yet.' : (j.message ?? j.error)); load();
  }
  return <><h1>{tr('onboarding')}</h1>
    {state && <p>{state.percent}% — {Object.entries(state.steps).map(([k, v]: any) => `${v ? '✓' : '○'} ${k}`).join(' · ')}</p>}
    <input style={input} placeholder="Bio" value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })} />
    <input style={input} placeholder={tr('city')} value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} />
    <input style={input} placeholder="Seeking (comma list: woman, man, non-binary…)" value={form.seeking} onChange={e => setForm({ ...form, seeking: e.target.value })} />
    <input style={input} placeholder="Interests (comma list)" value={form.interests} onChange={e => setForm({ ...form, interests: e.target.value })} />
    <select style={input} value={form.intent} onChange={e => setForm({ ...form, intent: e.target.value })}>
      {['dating', 'relationship', 'friends', 'exploring'].map(x => <option key={x}>{x}</option>)}</select>
    <button style={btn} onClick={save}>{tr('save')}</button>
    <h2>{tr('photos')}</h2>
    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
    <ul>{photos.map(p => <li key={p.id}>{p.url} — {p.status}
      <button style={btn} onClick={async () => { await call(`/profile/photos/${p.id}`, token, undefined, 'DELETE'); load(); }}>Delete</button></li>)}</ul>
    {msg && <p role="status">{msg}</p>}
    <p><a href="/discover" style={{ color: '#FF7A59' }}>{tr('discover')} →</a></p></>;
}
