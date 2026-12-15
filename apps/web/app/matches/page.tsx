'use client';
import { useEffect, useState } from 'react';
import { RequireAuth, call, input, btn, ghost, useLocale } from '../lib';
export default function Matches() { const [, , tr] = useLocale(); return <RequireAuth>{token => <Inner token={token} tr={tr} />}</RequireAuth>; }
function Inner({ token, tr }: any) {
  const [matches, setMatches] = useState<any[]>([]); const [chat, setChat] = useState<any>(null);
  const [msgs, setMsgs] = useState<any[]>([]); const [text, setText] = useState(''); const [msg, setMsg] = useState('');
  async function load() { try { setMatches(await call('/matches', token)); } catch (e: any) { setMsg(e.message); } }
  useEffect(() => { load(); }, []);
  async function open(m: any) { setChat(m); setMsgs(await call(`/matches/${m.id}/messages`, token)); load(); }
  async function send() { if (!chat || !text.trim()) return;
    try { await call(`/matches/${chat.id}/messages`, token, { body: text }); setText(''); open(chat); } catch (e: any) { setMsg(e.message); } }
  return <><h1>{tr('matches')}</h1>{msg && <p role="alert">{msg}</p>}
    {matches.length === 0 && <p>{tr('noMatches')}</p>}
    {matches.map(m => <div key={m.id}><button style={btn} onClick={() => open(m)}>{m.with.displayName}{m.unread ? ` (${m.unread})` : ''}</button>
      <button style={ghost} onClick={async () => { await call(`/matches/${m.id}/unmatch`, token, {}); setChat(null); load(); }}>Unmatch</button>
      <button style={ghost} onClick={async () => { await call('/safety/block', token, { targetId: m.with.id }); setChat(null); load(); }}>{tr('block')}</button></div>)}
    {chat && <div style={{ background: '#FFF7F0', color: '#2A0E2E', borderRadius: 20, padding: 20, marginTop: 16 }}>
      <h3>{chat.with.displayName}</h3>
      {msgs.map((m: any) => <p key={m.id}><b>{m.senderId === chat.with.id ? chat.with.displayName : 'You'}:</b> {m.body}{m.readAt && m.senderId !== chat.with.id ? ' ✓✓' : ''}</p>)}
      <input style={input} value={text} onChange={e => setText(e.target.value)} placeholder={tr('message')} onKeyDown={e => e.key === 'Enter' && send()} />
      <button style={btn} onClick={send}>{tr('send')}</button></div>}</>;
}
