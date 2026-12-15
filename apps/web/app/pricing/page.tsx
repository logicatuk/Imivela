'use client';
import { useState } from 'react';
import { Shell, call, getToken, btn, useLocale } from '../lib';
const PLANS = [
  ['free', 0, '30 likes/day · 10 new conversations/day'],
  ['plus', 9.99, 'Unlimited likes · undo · incognito'],
  ['gold', 19.99, 'Who liked you · 5 super-likes/day · boosts'],
  ['platinum', 29.99, 'Priority · 10 super-likes/day · travel mode'],
] as const;
export default function Pricing() {
  const [, , tr] = useLocale(); const [msg, setMsg] = useState('');
  return <Shell><h1>{tr('pricingTitle')}</h1><p>{tr('checkoutNotConfigured')}</p>
    {PLANS.map(([id, price, feats]) => <section key={id} style={{ background: '#3D1745', borderRadius: 20, padding: 20, margin: '12px 0' }}>
      <h2 style={{ textTransform: 'capitalize' }}>{id} — ${price}{tr('month')}</h2><p>{feats}</p>
      {id !== 'free' && <><button style={btn} onClick={async () => { try { const r = await call('/checkout', getToken(), { plan: id, via: 'stripe' }); setMsg(`${r.checkout}: ${r.note}`); } catch (e: any) { setMsg(e.message); } }}>Stripe / Apple Pay / Google Pay</button>
      <button style={btn} onClick={async () => { try { const r = await call('/checkout', getToken(), { plan: id, via: 'paypal' }); setMsg(`${r.checkout}: ${r.note}`); } catch (e: any) { setMsg(e.message); } }}>PayPal</button></>}
    </section>)}
    {msg && <p role="status">{msg}</p>}
    <p>In-app subscriptions use Apple/Google billing via RevenueCat once store accounts exist.</p></Shell>;
}
