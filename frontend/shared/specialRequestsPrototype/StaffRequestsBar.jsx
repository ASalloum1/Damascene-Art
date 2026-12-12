// PROTOTYPE ONLY (#244). The switcher bar on the admin's requests page: the board with the
// request page's decision variants (R1 to R3) and the log's variants (L1 to L3), the forced
// data state, «طلب تجريبي» (opens a stand-in request in each decision state), the decision
// variant for a request opened from the log, «فتح من إشعار» (opens a request the way a
// notification link would), and «إنهاء النموذج» (back to the app as it is today).

import { BellRing, LogOut } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import PrototypeVariantBar, { PrototypeBarButton, PrototypeBarSelect } from './PrototypeVariantBar.jsx';
import { appHref, goToPrototypeHref } from './prototypeUrl.js';
import {
  REQUEST_STATES, decisionVariantOf, exitPrototype, isLogVariant, lastVariant, openRequestParam, setDecisionVariant,
  setRequestsState, staffVariantHref, staffVariants,
} from './useRequestsPrototype.js';

// One stand-in request per state of the decision section.
export const SAMPLE_REQUESTS = [
  { key: 'special_order-41', ar: 'قبل القرار: جديد', en: 'Before the decision: new' },
  { key: 'wholesale-11', ar: 'قبل القرار: بانتظار موافقة الزبون', en: 'Before the decision: awaiting the customer' },
  { key: 'special_order-38', ar: 'مقبول: قيد التجهيز', en: 'Accepted: preparing' },
  { key: 'wholesale-7', ar: 'مقبول: تم الشحن', en: 'Accepted: shipped' },
  { key: 'special_order-33', ar: 'مقبول: تم التسليم', en: 'Accepted: delivered' },
  { key: 'special_order-35', ar: 'مرفوض مع سبب', en: 'Rejected, with a reason' },
  { key: 'wholesale-6', ar: 'مرفوض بلا سبب', en: 'Rejected, no reason' },
  { key: 'special_order-36', ar: 'مغلق', en: 'Closed' },
  { key: 'special_order-34', ar: 'ملغي بعد القبول', en: 'Cancelled after acceptance' },
];

// The newest unread request in the stand-in list (wholesale #12, «فندق الياسمين»).
const NOTIFIED_REQUEST = 'wholesale-12';

export default function StaffRequestsBar({ base, prototype, notify }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';

  function openFromNotification() {
    notify?.({
      type: 'info',
      message: english
        ? 'Notification: new wholesale request from Al-Yasmin Hotel. Opening the request itself.'
        : 'إشعار: طلب جملة جديد من فندق الياسمين. يفتح الإشعار الطلب نفسه.',
    });
    // A notification opens the request on the board.
    goToPrototypeHref(staffVariantHref(base, isLogVariant(prototype.variant) ? lastVariant('board') : prototype.variant, { request: NOTIFIED_REQUEST }));
  }

  // The page exists only inside the prototype, so leaving it returns to «طلبات الزبائن».
  function leavePrototype() {
    exitPrototype();
    window.location.assign(appHref(base, 'orders'));
  }

  return (
    <PrototypeVariantBar
      variants={staffVariants(base)}
      current={prototype.variant}
      states={REQUEST_STATES}
      stateValue={prototype.state}
      onStateChange={setRequestsState}
    >
      <PrototypeBarSelect
        label={english ? 'Open a stand-in request' : 'فتح طلب تجريبي'}
        value={SAMPLE_REQUESTS.some((r) => r.key === prototype.requestKey) ? prototype.requestKey : ''}
        options={[
          { value: '', label: english ? 'Request state…' : 'حالة طلب…' },
          ...SAMPLE_REQUESTS.map((r) => ({ value: r.key, label: english ? r.en : r.ar })),
        ]}
        onChange={(key) => openRequestParam(key || null)}
      />
      {isLogVariant(prototype.variant) && prototype.requestKey ? (
        <PrototypeBarSelect
          label={english ? 'Decision section variant' : 'نموذج قسم القرار'}
          value={String(decisionVariantOf(prototype))}
          options={[1, 2, 3].map((n) => ({ value: String(n), label: `R${n}` }))}
          onChange={(n) => setDecisionVariant(Number(n))}
        />
      ) : null}
      <PrototypeBarButton icon={BellRing} label={english ? 'From a notification' : 'فتح من إشعار'} onClick={openFromNotification} />
      <PrototypeBarButton icon={LogOut} label={english ? 'Exit prototype' : 'إنهاء النموذج'} onClick={leavePrototype} />
    </PrototypeVariantBar>
  );
}
