import { ACCOUNT_COPY } from '../account/words/account';
import { ADDRESSES_COPY } from '../account/words/addresses';
import { GUEST_WORDS } from '../account/words/guest';
import { useLang } from '../lib/lang';
import { Private } from '../parts/Private';
import { SignInFirst } from '../parts/SignInFirst';

const OfAccount = () => { const { lang } = useLang(); return <SignInFirst title={ACCOUNT_COPY[lang].title}>{GUEST_WORDS[lang].account}</SignInFirst>; };
const OfAddresses = () => { const { lang } = useLang(); return <SignInFirst title={ADDRESSES_COPY[lang].title}>{GUEST_WORDS[lang].addresses}</SignInFirst>; };
export const AccountGate = () => <Private guest={<OfAccount />} />;
export const AddressesGate = () => <Private guest={<OfAddresses />} />;
