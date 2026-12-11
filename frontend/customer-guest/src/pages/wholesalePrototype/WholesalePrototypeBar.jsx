// PROTOTYPE ONLY (#244). The storefront's variant switcher, the forced send state
// (`?wholesale-state=`), language and theme, and an example-filling button.
// Round 2 (11 Dec): the owner approved variant C, so the bar lists only C's two views:
// the stepped form and «طلباتي» after sending. Round-1 A and B stay on disk, unlisted.

import { useMemo } from 'react';
import { WandSparkles } from 'lucide-react';
import PrototypeVariantBar, { PrototypeBarButton } from '../../../../shared/specialRequestsPrototype/PrototypeVariantBar.jsx';
import {
  appHref,
  setPrototypeParams,
  useLocationSearch,
} from '../../../../shared/specialRequestsPrototype/prototypeUrl.js';
import { COPY } from './prototypeCopy.js';
import { requestCopyFor } from './requestCopy.js';

const STATE_PARAM = 'wholesale-state';
const STATE_VALUES = ['ok', 'send-error', 'slow'];
const STATES = [
  { value: 'ok', ar: COPY.ar.stateOk, en: COPY.en.stateOk },
  { value: 'send-error', ar: COPY.ar.stateError, en: COPY.en.stateError },
  { value: 'slow', ar: COPY.ar.stateSlow, en: COPY.en.stateSlow },
];

const AR = requestCopyFor(false);
const EN = requestCopyFor(true);
// `key` is what the bar shows and matches `current`; both views open with `?variant=C`.
const VARIANT_PAGES = [
  { key: 'C', slug: 'custom-order', name: { ar: AR.variantCForm, en: EN.variantCForm } },
  { key: 'C2', slug: 'orders', name: { ar: AR.variantCOrders, en: EN.variantCOrders } },
];

/** Hrefs keep the forced state, so switching to another page does not reset it. */
const buildVariants = (state) => VARIANT_PAGES.map(({ key, slug, name }) => ({
  key,
  name,
  href: appHref(import.meta.env.BASE_URL, slug, state === 'ok' ? { variant: 'C' } : { variant: 'C', [STATE_PARAM]: state }),
}));

export function WholesalePrototypeBar({ variant, english, onFillExample }) {
  const search = useLocationSearch();
  const requested = new URLSearchParams(search).get(STATE_PARAM);
  const state = STATE_VALUES.includes(requested) ? requested : 'ok';
  const variants = useMemo(() => buildVariants(state), [state]);
  const t = requestCopyFor(english);

  return (
    <PrototypeVariantBar
      variants={variants}
      current={variant}
      states={STATES}
      stateValue={state}
      onStateChange={(value) => setPrototypeParams({ [STATE_PARAM]: value === 'ok' ? null : value })}
      withPreferences
      clearCorner
    >
      {onFillExample ? <PrototypeBarButton icon={WandSparkles} label={t.fillExample} onClick={onFillExample} /> : null}
    </PrototypeVariantBar>
  );
}

export default WholesalePrototypeBar;
