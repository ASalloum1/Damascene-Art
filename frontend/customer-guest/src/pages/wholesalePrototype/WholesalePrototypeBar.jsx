// PROTOTYPE ONLY (#244). The storefront's variant switcher: variants A to C, the forced
// send state (`?wholesale-state=`), language and theme, and an example-filling button.

import { useMemo } from 'react';
import { WandSparkles } from 'lucide-react';
import PrototypeVariantBar, { PrototypeBarButton } from '../../../../shared/specialRequestsPrototype/PrototypeVariantBar.jsx';
import {
  appHref,
  setPrototypeParams,
  useLocationSearch,
} from '../../../../shared/specialRequestsPrototype/prototypeUrl.js';
import { COPY, copyFor } from './prototypeCopy.js';

const STATE_PARAM = 'wholesale-state';
const STATE_VALUES = ['ok', 'send-error', 'slow'];
const STATES = [
  { value: 'ok', ar: COPY.ar.stateOk, en: COPY.en.stateOk },
  { value: 'send-error', ar: COPY.ar.stateError, en: COPY.en.stateError },
  { value: 'slow', ar: COPY.ar.stateSlow, en: COPY.en.stateSlow },
];

const VARIANT_PAGES = [
  { key: 'A', slug: 'custom-order', name: { ar: COPY.ar.variantA, en: COPY.en.variantA } },
  { key: 'B', slug: 'wholesale', name: { ar: COPY.ar.variantB, en: COPY.en.variantB } },
  { key: 'C', slug: 'custom-order', name: { ar: COPY.ar.variantC, en: COPY.en.variantC } },
];

/** Hrefs keep the forced state, so switching to another page does not reset it. */
const buildVariants = (state) => VARIANT_PAGES.map(({ key, slug, name }) => ({
  key,
  name,
  href: appHref(import.meta.env.BASE_URL, slug, state === 'ok' ? { variant: key } : { variant: key, [STATE_PARAM]: state }),
}));

export function WholesalePrototypeBar({ variant, english, onFillExample }) {
  const search = useLocationSearch();
  const requested = new URLSearchParams(search).get(STATE_PARAM);
  const state = STATE_VALUES.includes(requested) ? requested : 'ok';
  const variants = useMemo(() => buildVariants(state), [state]);
  const t = copyFor(english);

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
