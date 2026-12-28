import { GUEST_WORDS } from '../account/words/guest';
import { WISHLIST_COPY } from '../account/words/wishlist';
import { useLang } from '../lib/lang';
import { Private } from '../parts/Private';
import { SignInFirst } from '../parts/SignInFirst';

const Guest = () => { const { lang } = useLang(); return <SignInFirst title={WISHLIST_COPY[lang].title}>{GUEST_WORDS[lang].wishlist}</SignInFirst>; };
export const Gate = () => <Private guest={<Guest />} />;
