// PROTOTYPE ONLY (#244). The switcher bar on the admin's requests page: the approved
// board (C) and the log variants 1, 2 and 3, the forced data state, «فتح من إشعار»
// (opens a request the way a notification link would), and «إنهاء النموذج» (back to
// the app as it is today).

import { BellRing, LogOut } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import PrototypeVariantBar, { PrototypeBarButton } from './PrototypeVariantBar.jsx';
import { appHref, goToPrototypeHref } from './prototypeUrl.js';
import {
  BOARD_VARIANT, REQUEST_STATES, exitPrototype, setRequestsState, staffVariantHref, staffVariants,
} from './useRequestsPrototype.js';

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
    goToPrototypeHref(staffVariantHref(base, BOARD_VARIANT, { request: NOTIFIED_REQUEST }));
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
      <PrototypeBarButton icon={BellRing} label={english ? 'From a notification' : 'فتح من إشعار'} onClick={openFromNotification} />
      <PrototypeBarButton icon={LogOut} label={english ? 'Exit prototype' : 'إنهاء النموذج'} onClick={leavePrototype} />
    </PrototypeVariantBar>
  );
}
