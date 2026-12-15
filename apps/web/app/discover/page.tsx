'use client';
import { useEffect, useState } from 'react';
import { RequireAuth, call, API, btn, ghost, useLocale } from '../lib';
export default function Discover() { const [, , tr] = useLocale(); return <RequireAuth>{token => <Inner token={token} tr={tr} />}</RequireAuth>; }
function Inner({ token, tr }: any) {
  const [deck, setDeck] = useState<any[]>([]); const [usage, setUsage] = useState<any>(null); const [msg, setMsg] = useState(''); const [liked, setLiked] = useState<any>(null);
  async function load() { try { const d = await call('/discovery/deck', token); setDeck(d.profiles); setUsage(d.usage); } catch (e: any) { setMsg(e.message); } }
  useEffect(() => { load(); }, []);
  async function swipe(kind: string) { const p = deck[0]; if (!p) return;
    try { const r = await call('/discovery/swipe', token, { targetId: p.id, kind });
      setMsg(r.match ? `${tr('match')} ${r.match.with.displayName}` : r.demo ? tr('demoLabel') : ''); load(); }
    catch (e: any) { setMsg(e.message); } }
  const p = deck[0];
  return <><h1>{tr('discover')}</h1>
    {usage && <p>{usage.plan} · likes {usage.likesToday}/{usage.likesLimit ?? '∞'} · super {usage.superLikesToday}/{usage.superLikesLimit}</p>}
    {msg && <p role="status">{msg}</p>}
    {p ? <article style={{ background: 'linear-gradient(135deg,#FF4D7D,#8B5CF6)', padding: 32, borderRadius: 28 }}>
      {p.photos?.[0] && <img src={p.photos[0].startsWith('/') ? API + p.photos[0] : p.photos[0]} alt="" style={{ width: '100%', maxHeight: 420, objectFit: 'cover', borderRadius: 20 }} />}
      <h2>{p.displayName}, {p.age}</h2><p>{p.city} · {p.bio}</p><p>{(p.interests ?? []).join(' · ')}</p>
      {p.isDemo && <b>{p.demoLabel ?? tr('demoLabel')}</b>}
      <div><button style={btn} onClick={() => swipe('pass')}>{tr('pass')}</button>
        <button style={btn} onClick={() => swipe('like')}>{tr('like')}</button>
        <button style={btn} onClick={() => swipe('superlike')}>{tr('superLike')}</button></div>
      <div><button style={ghost} onClick={async () => { await call('/safety/report', token, { targetId: p.id, reason: 'reported_from_deck' }); setMsg(tr('reported')); load(); }}>{tr('report')}</button>
        <button style={ghost} onClick={async () => { await call('/safety/block', token, { targetId: p.id }); load(); }}>{tr('block')}</button>
        <button style={ghost} onClick={async () => { try { await call('/discovery/undo', token, {}); load(); } catch (e: any) { setMsg(e.message); } }}>{tr('undo')}</button></div>
    </article> : <p>{tr('noProfiles')}</p>}
    <p><button style={ghost} onClick={async () => setLiked(await call('/discovery/who-liked-me', token))}>{tr('whoLikedMe')}</button>
      {liked && <span> {liked.count}{liked.blurred ? ' (Gold to see who)' : `: ${liked.profiles.map((x: any) => x.displayName).join(', ')}`}</span>}</p></>;
}
