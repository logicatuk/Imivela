'use client';
import { useState } from 'react';
import { Shell, call, input, btn, useLocale } from './lib';
export default function Landing() {
  const [, , tr] = useLocale();
  const [email, setEmail] = useState(''); const [city, setCity] = useState('London'); const [msg, setMsg] = useState('');
  return <Shell>
    <h1 style={{ fontFamily: 'Georgia', fontSize: 64, margin: '24px 0 8px' }}>imivela</h1>
    <p style={{ fontSize: 26 }}>{tr('hero')}</p><p>{tr('heroSub')} {tr('adultsOnly')}</p>
    <p><a href="/auth"><button style={btn}>{tr('createAccount')}</button></a><a href="/discover"><button style={btn}>{tr('discover')}</button></a></p>
    <section style={{ background: '#3D1745', borderRadius: 24, padding: 24, marginTop: 32 }}>
      <h2>{tr('joinWaitlist')}</h2>
      <input style={input} placeholder={tr('email')} value={email} onChange={e => setEmail(e.target.value)} />
      <input style={input} placeholder={tr('city')} value={city} onChange={e => setCity(e.target.value)} />
      <button style={btn} onClick={async () => { try { const r = await call('/waitlist', undefined, { email, city }); setMsg(`✓ #${r.position}`); } catch (e: any) { setMsg(e.message); } }}>{tr('joinWaitlist')}</button>
      {msg && <p role="status">{msg}</p>}
      <p>Real density, never fake users. Demo profiles are always labelled.</p>
    </section>
  </Shell>;
}
