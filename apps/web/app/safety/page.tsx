'use client';
import { Shell, useLocale } from '../lib';
export default function Safety() {
  const [, , tr] = useLocale();
  return <Shell><h1>{tr('safetyTitle')}</h1>
    <ul>
      <li>Adults 18+ only. Report and block in two taps, everywhere.</li>
      <li>Photos are moderated before they become public.</li>
      <li>Never send money, gift cards or crypto to someone you met online — classic scam.</li>
      <li>Meet in a public place first, tell a friend where you are, arrange your own transport.</li>
      <li>Women, lesbian and trans users: incognito mode and who-can-message controls in your profile.</li>
      <li>Demo profiles are labelled and can never message you. Imivela never uses fake users.</li>
      <li>In danger? Contact local emergency services first.</li>
    </ul></Shell>;
}
