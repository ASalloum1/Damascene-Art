import { GUEST_WORDS } from '../account/words/guest';
import { MY_REVIEWS } from '../account/words/reviews';
import { useLang } from '../lib/lang';
import { Private } from '../parts/Private';
import { SignInFirst } from '../parts/SignInFirst';

const Guest = () => { const { t, lang } = useLang(); return <SignInFirst title={t(...MY_REVIEWS.title)}>{GUEST_WORDS[lang].reviews}</SignInFirst>; };
export const Gate = () => <Private guest={<Guest />} />;
