'use client';
import { useEffect, useState } from 'react';
import { RequireAuth, call, input, btn, useLocale } from '../lib';
export default function Profile() { const [, , tr] = useLocale(); return <RequireAuth>{token => <Inner token={token} tr={tr} />}</RequireAuth>; }
function Inner({ token, tr }: any) {
  const [me, setMe] = useState<any>(null); const [bio, setBio] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { call('/auth/me', token).then(r => { setMe(r); setBio(r.profile.bio ?? ''); }).catch((e: any) => setMsg(e.message)); }, []);
  if (!me) return <p>{msg || '…'}</p>;
  return <><h1>{me.profile.displayName}, {me.profile.age}</h1>
    <p>{me.user.email} · {me.user.plan} · {me.profile.city}</p>
    <input style={input} placeholder="Bio" value={bio} onChange={e => setBio(e.target.value)} />
    <button style={btn} onClick={async () => { await call('/profile', token, { bio }, 'PUT'); setMsg('✓'); }}>{tr('save')}</button>
    <p><a href="/onboarding" style={{ color: '#FF7A59' }}>{tr('onboarding')} / {tr('photos')} →</a></p>
    {msg && <p role="status">{msg}</p>}</>;
}
