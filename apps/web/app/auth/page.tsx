'use client';
import { useState } from 'react';
import { Shell, call, input, btn, ghost, ProviderButtons, useLocale } from '../lib';
export default function Auth() {
  const [, , tr] = useLocale();
  const [mode, setMode] = useState<'register' | 'login' | 'otp'>('register');
  const [form, setForm] = useState({ email: '', password: '', dob: '1996-01-01', displayName: '', gender: 'woman', city: 'London' });
  const [code, setCode] = useState(''); const [msg, setMsg] = useState('');
  async function submit() {
    try {
      if (mode === 'otp') {
        if (!code) { const r = await call('/auth/otp/request', undefined, { channel: 'email', destination: form.email }); setMsg(r.devCode ? `Dev code: ${r.devCode}` : r.note); return; }
        const r = await call('/auth/otp/verify', undefined, { channel: 'email', destination: form.email, code });
        if (r.token) { localStorage.setItem('imivela_token', r.token); location.href = '/discover'; } else setMsg('Verified — create your account to continue.');
        return;
      }
      const r = await call(mode === 'register' ? '/auth/register' : '/auth/login', undefined, form);
      localStorage.setItem('imivela_token', r.token); location.href = mode === 'register' ? '/onboarding' : '/discover';
    } catch (e: any) { setMsg(e.message); }
  }
  return <Shell><h1>{tr('tagline')}</h1><p>{tr('adultsOnly')}</p>
    <div>{(['register', 'login', 'otp'] as const).map(m => <button key={m} style={{ ...btn, opacity: mode === m ? 1 : .5 }} onClick={() => setMode(m)}>{m === 'otp' ? 'Email code' : tr(m === 'register' ? 'createAccount' : 'logIn')}</button>)}</div>
    <input style={input} placeholder={tr('email')} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
    {mode !== 'otp' && <input style={input} type="password" placeholder={tr('password')} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />}
    {mode === 'otp' && <input style={input} placeholder="6-digit code" value={code} onChange={e => setCode(e.target.value)} />}
    {mode === 'register' && <>
      <input style={input} placeholder={tr('displayName')} value={form.displayName} onChange={e => setForm({ ...form, displayName: e.target.value })} />
      <input style={input} type="date" value={form.dob} onChange={e => setForm({ ...form, dob: e.target.value })} />
      <select style={input} value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
        {['woman', 'man', 'non-binary', 'trans woman', 'trans man', 'self-describe'].map(g => <option key={g}>{g}</option>)}</select>
      <input style={input} placeholder={tr('city')} value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></>}
    <button style={btn} onClick={submit}>{mode === 'otp' && !code ? 'Send code' : tr(mode === 'register' ? 'createAccount' : 'logIn')}</button>
    {msg && <p role="alert">{msg}</p>}
    <hr style={{ borderColor: '#8B5CF655' }} /><ProviderButtons />
    <p><button style={ghost} onClick={async () => { try { const r = await call('/auth/password-reset/request', undefined, { email: form.email }); setMsg(r.devCode ? `Reset dev code: ${r.devCode}` : r.note); } catch (e: any) { setMsg(e.message); } }}>Forgot password</button></p>
  </Shell>;
}
