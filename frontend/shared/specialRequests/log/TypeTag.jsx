// The request type pill (gold «مخصص», blue «جملة»), ported verbatim from round 3's
// shared/specialRequestsPrototype/RequestParts.jsx (e8811a1b^) for the log in #245 round 5.
// `type` is round 3's key: `special_order` or `wholesale`, or `restoration` (fromLogApi.js sets it).

import { Boxes, Sparkles, Wrench } from 'lucide-react';
import { useRestorationVariant } from '../restoration/variant.js';
import s from './TypeTag.module.css';

// Round 3's labels, from its requestsModel.js.
const TYPE_META = {
  special_order: { ar: 'طلب مخصص', en: 'Custom order', short: { ar: 'مخصص', en: 'Custom' } },
  wholesale: { ar: 'طلب جملة', en: 'Wholesale request', short: { ar: 'جملة', en: 'Wholesale' } },
  // #415
  restoration: { ar: 'طلب ترميم', en: 'Restoration request', short: { ar: 'ترميم', en: 'Restoration request' } },
};

const ICONS = { special_order: Sparkles, wholesale: Boxes, restoration: Wrench };

export function TypeTag({ type, english, compact = false }) {
  // Option A of #415 leaves a restoration in the custom order's colours.
  const asCustom = useRestorationVariant() === 'a' && type === 'restoration';
  const mark = asCustom ? 'special_order' : type;
  const Icon = ICONS[mark];
  const meta = TYPE_META[type];
  return (
    <span className={s.typeTag} data-type={mark}>
      <Icon size={compact ? 12 : 14} aria-hidden="true" />
      {compact ? meta.short[english ? 'en' : 'ar'] : meta[english ? 'en' : 'ar']}
    </span>
  );
}
