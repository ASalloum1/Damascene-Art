import { GUEST_WORDS } from '../account/words/guest';
import { useLang } from '../lib/lang';
import { Private } from '../parts/Private';
import { SignInFirst } from '../parts/SignInFirst';

const Guest = () => { const { t, lang } = useLang(); return <SignInFirst title={t('سلتك', 'Your cart')}>{GUEST_WORDS[lang].cart}</SignInFirst>; };
export const Gate = () => <Private guest={<Guest />} />;
