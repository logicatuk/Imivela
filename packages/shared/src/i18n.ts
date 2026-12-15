// i18n structure EN/FR/AR (AR = RTL). Keys shared by web + mobile + API messages.
export type Locale = 'en' | 'fr' | 'ar';
export const locales: Locale[] = ['en', 'fr', 'ar'];
export const dirOf = (l: Locale) => (l === 'ar' ? 'rtl' : 'ltr');
const en = {
  tagline: 'Love, inclusively.', adultsOnly: 'Adults 18+ only.', joinWaitlist: 'Join the waitlist',
  createAccount: 'Create account', logIn: 'Log in', logOut: 'Log out', email: 'Email', password: 'Password (10+ characters)',
  displayName: 'Display name', city: 'City', discover: 'Discover', matches: 'Matches', profile: 'Profile',
  settings: 'Settings', safety: 'Safety', pricing: 'Pricing', admin: 'Super admin', like: 'Like ♥', pass: 'Pass',
  superLike: 'Super like ★', report: 'Report', block: 'Block', send: 'Send', message: 'Message…',
  demoLabel: 'Demo profile — not a real person', noMatches: 'No matches yet.', noProfiles: 'No more profiles right now.',
  needsAccount: 'Coming when the developer account is connected.', checkoutNotConfigured: 'Checkout is not configured yet — no payment will be taken.',
  onboarding: 'Complete your profile', photos: 'Photos', save: 'Save', deleteAccount: 'Delete my account',
  safetyTitle: 'Safety centre', pricingTitle: 'Plans', free: 'Free', month: '/month',
  hero: 'Meet who you truly want — safely, inclusively.', heroSub: 'One account on Android, iOS and web. Women, lesbian and trans users explicitly welcome.',
  match: "It's a match!", reported: 'Reported. Our team will review.', language: 'Language',
  whoLikedMe: 'Who liked me', undo: 'Undo', incognito: 'Incognito mode', notifications: 'Notifications',
  providerApple: 'Continue with Apple', providerGoogle: 'Continue with Google', providerMicrosoft: 'Continue with Microsoft', providerPhone: 'Continue with phone',
} as const;
export type MsgKey = keyof typeof en;
const fr: Record<MsgKey, string> = {
  tagline: "L'amour, en toute inclusion.", adultsOnly: 'Adultes 18+ uniquement.', joinWaitlist: "Rejoindre la liste d'attente",
  createAccount: 'Créer un compte', logIn: 'Se connecter', logOut: 'Se déconnecter', email: 'E-mail', password: 'Mot de passe (10+ caractères)',
  displayName: 'Nom affiché', city: 'Ville', discover: 'Découvrir', matches: 'Matchs', profile: 'Profil',
  settings: 'Paramètres', safety: 'Sécurité', pricing: 'Tarifs', admin: 'Super admin', like: "J'aime ♥", pass: 'Passer',
  superLike: 'Super like ★', report: 'Signaler', block: 'Bloquer', send: 'Envoyer', message: 'Message…',
  demoLabel: 'Profil démo — pas une vraie personne', noMatches: 'Pas encore de match.', noProfiles: 'Plus de profils pour le moment.',
  needsAccount: 'Disponible quand le compte développeur sera connecté.', checkoutNotConfigured: "Le paiement n'est pas encore configuré — aucun paiement ne sera prélevé.",
  onboarding: 'Complétez votre profil', photos: 'Photos', save: 'Enregistrer', deleteAccount: 'Supprimer mon compte',
  safetyTitle: 'Centre de sécurité', pricingTitle: 'Formules', free: 'Gratuit', month: '/mois',
  hero: 'Rencontrez qui vous voulez vraiment — en sécurité, sans exclusion.', heroSub: 'Un seul compte sur Android, iOS et web. Femmes, lesbiennes et personnes trans explicitement bienvenues.',
  match: "C'est un match !", reported: 'Signalé. Notre équipe va examiner.', language: 'Langue',
  whoLikedMe: "Qui m'a aimé", undo: 'Annuler', incognito: 'Mode incognito', notifications: 'Notifications',
  providerApple: 'Continuer avec Apple', providerGoogle: 'Continuer avec Google', providerMicrosoft: 'Continuer avec Microsoft', providerPhone: 'Continuer avec le téléphone',
};
const ar: Record<MsgKey, string> = {
  tagline: 'الحب، للجميع.', adultsOnly: 'للبالغين 18+ فقط.', joinWaitlist: 'انضم إلى قائمة الانتظار',
  createAccount: 'إنشاء حساب', logIn: 'تسجيل الدخول', logOut: 'تسجيل الخروج', email: 'البريد الإلكتروني', password: 'كلمة المرور (10+ أحرف)',
  displayName: 'الاسم المعروض', city: 'المدينة', discover: 'اكتشف', matches: 'المطابقات', profile: 'الملف الشخصي',
  settings: 'الإعدادات', safety: 'السلامة', pricing: 'الأسعار', admin: 'الإدارة', like: 'إعجاب ♥', pass: 'تخطي',
  superLike: 'إعجاب خارق ★', report: 'إبلاغ', block: 'حظر', send: 'إرسال', message: 'رسالة…',
  demoLabel: 'ملف تجريبي — ليس شخصاً حقيقياً', noMatches: 'لا مطابقات بعد.', noProfiles: 'لا ملفات أخرى الآن.',
  needsAccount: 'سيتوفر عند ربط حساب المطوّر.', checkoutNotConfigured: 'الدفع غير مهيأ بعد — لن يتم خصم أي مبلغ.',
  onboarding: 'أكمل ملفك الشخصي', photos: 'الصور', save: 'حفظ', deleteAccount: 'حذف حسابي',
  safetyTitle: 'مركز السلامة', pricingTitle: 'الباقات', free: 'مجاني', month: '/شهر',
  hero: 'قابل من تريد حقاً — بأمان وشمول.', heroSub: 'حساب واحد على Android وiOS والويب. النساء والمثليات والمتحولات مرحّب بهن صراحة.',
  match: 'إنها مطابقة!', reported: 'تم الإبلاغ. سيراجع فريقنا.', language: 'اللغة',
  whoLikedMe: 'من أعجب بي', undo: 'تراجع', incognito: 'وضع التخفي', notifications: 'الإشعارات',
  providerApple: 'المتابعة مع Apple', providerGoogle: 'المتابعة مع Google', providerMicrosoft: 'المتابعة مع Microsoft', providerPhone: 'المتابعة بالهاتف',
};
export const messages: Record<Locale, Record<MsgKey, string>> = { en, fr, ar };
export const t = (locale: Locale, key: MsgKey) => messages[locale]?.[key] ?? en[key];
export const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'fr' || v === 'ar';
