import { GUEST_WORDS } from '../account/words/guest';
import { useLang } from '../lib/lang';
import { CHECKOUT, PLACED } from '../orders/checkoutWords';
import { Private } from '../parts/Private';
import { SignInFirst } from '../parts/SignInFirst';

const OfCheckout = () => { const { lang } = useLang(); return <SignInFirst title={CHECKOUT[lang].title}>{GUEST_WORDS[lang].checkout}</SignInFirst>; };
const OfPlaced = () => { const { lang } = useLang(); return <SignInFirst title={PLACED[lang].title}>{GUEST_WORDS[lang].account}</SignInFirst>; };
export const CheckoutGate = () => <Private guest={<OfCheckout />} />;
export const PlacedGate = () => <Private guest={<OfPlaced />} />;
