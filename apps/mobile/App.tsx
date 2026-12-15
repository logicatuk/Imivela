import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, ScrollView, I18nManager } from 'react-native';
import { demoProfiles, brand, t, type Locale } from '@imivela/shared';
// Set EXPO_PUBLIC_API_URL to your machine's LAN IP when testing on a phone.
const API = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';
type Screen = 'auth' | 'onboarding' | 'deck' | 'matches' | 'chat' | 'profile' | 'settings' | 'safety' | 'pricing';
async function call(path: string, token?: string, body?: unknown, method = body ? 'POST' : 'GET') {
  const r = await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message ?? j.error ?? `HTTP ${r.status}`);
  return j;
}
export default function App() {
  const [screen, setScreen] = useState<Screen>('auth');
  const [locale, setLocale] = useState<Locale>('en');
  const tr = (k: Parameters<typeof t>[1]) => t(locale, k);
  const [token, setToken] = useState(''); const [deck, setDeck] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]); const [chat, setChat] = useState<any>(null);
  const [msgs, setMsgs] = useState<any[]>([]); const [text, setText] = useState('');
  const [me, setMe] = useState<any>(null); const [msg, setMsg] = useState(''); const [demoIdx, setDemoIdx] = useState(0);
  const [form, setForm] = useState({ email: '', password: '', displayName: '', dob: '1996-01-01', gender: 'woman', city: 'London', bio: '' });
  async function refresh(tok = token) {
    const d = await call('/discovery/deck', tok); setDeck(d.profiles);
    setMatches(await call('/matches', tok)); setMe(await call('/auth/me', tok));
  }
  async function auth(mode: 'register' | 'login') {
    try { const r = await call(`/auth/${mode}`, undefined, form); setToken(r.token); await refresh(r.token); setScreen(mode === 'register' ? 'onboarding' : 'deck'); }
    catch (e: any) { setMsg(`${e.message} (API at ${API}?)`); }
  }
  async function swipe(kind: string) { const p = deck[0]; if (!p) return;
    try { const r = await call('/discovery/swipe', token, { targetId: p.id, kind });
      setMsg(r.match ? `${tr('match')} ${r.match.with.displayName}` : r.demo ? tr('demoLabel') : ''); await refresh(); }
    catch (e: any) { setMsg(e.message); } }
  async function openChat(m: any) { setChat(m); setMsgs(await call(`/matches/${m.id}/messages`, token)); setScreen('chat'); }
  const B = ({ label, onPress }: any) => <Pressable style={s.b} onPress={onPress}><Text style={s.bt}>{label}</Text></Pressable>;
  const Tabs = () => <View style={s.tabs}>{(['deck', 'matches', 'profile', 'pricing', 'safety', 'settings'] as Screen[]).map(x =>
    <Pressable key={x} onPress={() => setScreen(x)}><Text style={[s.tab, screen === x && s.tabOn]}>{x}</Text></Pressable>)}</View>;
  const Lang = () => <View style={s.row}>{(['en', 'fr', 'ar'] as Locale[]).map(l =>
    <Pressable key={l} onPress={() => { setLocale(l); I18nManager.forceRTL(l === 'ar'); }}><Text style={[s.tab, locale === l && s.tabOn]}>{l.toUpperCase()}</Text></Pressable>)}</View>;

  if (screen === 'auth') return <ScrollView contentContainerStyle={s.c}>
    <Text style={s.logo}>imivela</Text><Text style={s.t}>{tr('tagline')} {tr('adultsOnly')}</Text><Lang />
    {(['email', 'password', 'displayName', 'city'] as const).map(k =>
      <TextInput key={k} style={s.input} placeholder={k} placeholderTextColor="#999" secureTextEntry={k === 'password'}
        autoCapitalize="none" value={(form as any)[k]} onChangeText={v => setForm({ ...form, [k]: v })} />)}
    <B label={tr('createAccount')} onPress={() => auth('register')} />
    <B label={tr('logIn')} onPress={() => auth('login')} />
    {(['apple', 'google', 'microsoft', 'phone'] as const).map(p =>
      <B key={p} label={`${p} — ${tr('needsAccount')}`} onPress={async () => { const r = await call(`/auth/provider/${p}`).catch((e: any) => ({ state: e.message })); setMsg(`${p}: ${r.state}`); }} />)}
    {!!msg && <Text style={s.t}>{msg}</Text>}
    <Pressable onPress={() => setScreen('deck')}><Text style={s.t}>Preview demo profiles (labelled)</Text></Pressable>
  </ScrollView>;

  if (screen === 'onboarding') return <ScrollView contentContainerStyle={s.c}><Tabs />
    <Text style={s.logo}>{tr('onboarding')}</Text>
    <TextInput style={s.input} placeholder="Bio" value={form.bio} onChangeText={v => setForm({ ...form, bio: v })} />
    <B label={tr('save')} onPress={async () => { await call('/profile', token, { bio: form.bio, city: form.city, seeking: ['woman'] }, 'PUT'); await refresh(); setScreen('deck'); }} />
    <Text style={s.t}>{tr('photos')}: upload from web onboarding (moderated before public); native picker wired with store build.</Text>
    {!!msg && <Text style={s.t}>{msg}</Text>}</ScrollView>;

  if (screen === 'matches') return <ScrollView contentContainerStyle={s.c}><Tabs /><Text style={s.logo}>{tr('matches')}</Text>
    {matches.length === 0 ? <Text style={s.t}>{tr('noMatches')}</Text> :
      matches.map(m => <B key={m.id} label={`${m.with.displayName}${m.unread ? ` (${m.unread})` : ''}`} onPress={() => openChat(m)} />)}
  </ScrollView>;

  if (screen === 'chat' && chat) return <ScrollView contentContainerStyle={s.c}><Tabs />
    <Text style={s.logo}>{chat.with.displayName}</Text>
    {msgs.map((m: any) => <Text key={m.id} style={s.t}>{m.senderId === chat.with.id ? chat.with.displayName : 'You'}: {m.body}</Text>)}
    <TextInput style={s.input} placeholder={tr('message')} value={text} onChangeText={setText} />
    <B label={tr('send')} onPress={async () => { try { await call(`/matches/${chat.id}/messages`, token, { body: text }); setText(''); openChat(chat); } catch (e: any) { setMsg(e.message); } }} />
    <B label={tr('block')} onPress={async () => { await call('/safety/block', token, { targetId: chat.with.id }); await refresh(); setScreen('matches'); }} />
    {!!msg && <Text style={s.t}>{msg}</Text>}</ScrollView>;

  if (screen === 'profile') return <ScrollView contentContainerStyle={s.c}><Tabs />
    <Text style={s.logo}>{me?.profile?.displayName ?? tr('profile')}</Text>
    <Text style={s.t}>{me?.user?.email} · {me?.user?.plan} · {me?.profile?.city}</Text>
    <TextInput style={s.input} placeholder="Bio" value={form.bio} onChangeText={v => setForm({ ...form, bio: v })} />
    <B label={tr('save')} onPress={async () => { await call('/profile', token, { bio: form.bio }, 'PUT'); await refresh(); setMsg('✓'); }} />
    {!!msg && <Text style={s.t}>{msg}</Text>}</ScrollView>;

  if (screen === 'settings') return <ScrollView contentContainerStyle={s.c}><Tabs />
    <Text style={s.logo}>{tr('settings')}</Text><Lang />
    <B label={tr('notifications')} onPress={async () => { const n = await call('/notifications', token).catch(() => []); setMsg(`${n.length} notifications`); }} />
    <B label={tr('logOut')} onPress={() => { setToken(''); setScreen('auth'); }} />
    <B label={tr('deleteAccount')} onPress={async () => { await call('/auth/me', token, undefined, 'DELETE'); setToken(''); setScreen('auth'); }} />
    {!!msg && <Text style={s.t}>{msg}</Text>}</ScrollView>;

  if (screen === 'safety') return <ScrollView contentContainerStyle={s.c}><Tabs />
    <Text style={s.logo}>{tr('safetyTitle')}</Text>
    <Text style={s.t}>18+ only · report/block in two taps · photos moderated · never send money to someone you met online · meet in public first · demo profiles labelled, never fake users.</Text>
  </ScrollView>;

  if (screen === 'pricing') return <ScrollView contentContainerStyle={s.c}><Tabs />
    <Text style={s.logo}>{tr('pricingTitle')}</Text><Text style={s.t}>{tr('checkoutNotConfigured')}</Text>
    {[['plus', 9.99], ['gold', 19.99], ['platinum', 29.99]].map(([id, price]: any) =>
      <B key={id} label={`${id} $${price}${tr('month')}`} onPress={async () => { try { const r = await call('/checkout', token, { plan: id, via: 'revenuecat' }); setMsg(r.note); } catch (e: any) { setMsg(e.message); } }} />)}
    {!!msg && <Text style={s.t}>{msg}</Text>}</ScrollView>;

  const p = deck[0];
  if (!token || !p) { const d = demoProfiles[demoIdx % demoProfiles.length];
    return <View style={s.c}><Tabs /><View style={[s.card, { backgroundColor: d.gradient[0] }]}>
      <Text style={s.name}>{d.name}, {d.age}</Text><Text style={s.t}>{d.city}</Text><Text style={s.t}>{d.bio}</Text></View>
      <View style={s.row}><B label={tr('pass')} onPress={() => setDemoIdx(demoIdx + 1)} /><B label={tr('like')} onPress={() => setDemoIdx(demoIdx + 1)} /></View>
      {!!msg && <Text style={s.t}>{msg}</Text>}</View>; }
  return <View style={s.c}><Tabs /><View style={[s.card, { backgroundColor: brand.rose }]}>
    <Text style={s.name}>{p.displayName}, {p.age}</Text><Text style={s.t}>{p.city}</Text><Text style={s.t}>{p.bio}</Text>
    {p.isDemo && <Text style={s.t}>{p.demoLabel}</Text>}</View>
    <View style={s.row}><B label={tr('pass')} onPress={() => swipe('pass')} /><B label={tr('like')} onPress={() => swipe('like')} /><B label={tr('superLike')} onPress={() => swipe('superlike')} /></View>
    <View style={s.row}>
      <B label={tr('report')} onPress={async () => { await call('/safety/report', token, { targetId: p.id, reason: 'reported_from_deck' }); setMsg(tr('reported')); await refresh(); }} />
      <B label={tr('block')} onPress={async () => { await call('/safety/block', token, { targetId: p.id }); await refresh(); }} /></View>
    {!!msg && <Text style={s.t}>{msg}</Text>}</View>;
}
const s = StyleSheet.create({ c: { flexGrow: 1, backgroundColor: brand.plum, alignItems: 'center', justifyContent: 'center', padding: 24 },
  logo: { fontSize: 40, color: brand.cream, fontFamily: 'Georgia', margin: 12 }, t: { color: brand.cream, margin: 10, textAlign: 'center' },
  input: { backgroundColor: 'white', width: '100%', padding: 14, borderRadius: 12, margin: 6 },
  b: { backgroundColor: brand.rose, padding: 13, borderRadius: 999, margin: 6, minWidth: 170, alignItems: 'center' },
  bt: { color: 'white', fontWeight: '700' }, card: { width: '100%', height: 400, borderRadius: 28, padding: 24, justifyContent: 'flex-end' },
  name: { fontSize: 32, color: 'white', fontWeight: '800' }, row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginBottom: 12 },
  tab: { color: '#FFB3C6', margin: 6, textTransform: 'capitalize' }, tabOn: { color: 'white', fontWeight: '800' } });
