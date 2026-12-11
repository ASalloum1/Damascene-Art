// PROTOTYPE ONLY (#244). The admin's «الطلبات المخصصة وطلبات الجملة» page: the board
// (variant C, approved) under «الطلبات الواردة», and the log under «السجلّ» (variants
// 1, 2 and 3 for the owner to choose from). The header repeats the navy header approved
// in #86 (shared ProductsHubChrome); the body is the variant's own layout.

import { lazy, Suspense } from 'react';
import { History, Inbox, PackagePlus } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { ListState, PrototypeNote, scopeClass } from './RequestParts.jsx';
import StaffRequestsBar from './StaffRequestsBar.jsx';
import { goToPrototypeHref } from './prototypeUrl.js';
import {
  BOARD_VARIANT, LOG_VARIANT_KEYS, isLogVariant, staffVariantHref, useStaffRequestsPrototype,
} from './useRequestsPrototype.js';
import '../approvedRestockTheme.css';
import s from './SpecialRequestsPage.module.css';

const VARIANTS = {
  C: lazy(() => import('./RequestsVariantC.jsx')),
  1: lazy(() => import('./RequestsLog1.jsx')),
  2: lazy(() => import('./RequestsLog2.jsx')),
  3: lazy(() => import('./RequestsLog3.jsx')),
};

const FALLBACK = { variant: BOARD_VARIANT, state: 'ok', requestKey: null, fromUrl: false };

/**
 * @param ui the host app's kit: `{ Button, Badge }`
 * @param notify the host app's toast
 */
export default function SpecialRequestsPage({ ui, notify }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const prototype = useStaffRequestsPrototype() ?? FALLBACK;
  const Variant = VARIANTS[prototype.variant];
  const onLog = isLogVariant(prototype.variant);
  const base = import.meta.env.BASE_URL;
  const tabs = [
    { key: 'board', icon: Inbox, label: english ? 'Incoming requests' : 'الطلبات الواردة', variant: BOARD_VARIANT, current: !onLog },
    { key: 'log', icon: History, label: english ? 'Log' : 'السجلّ', variant: onLog ? prototype.variant : LOG_VARIANT_KEYS[0], current: onLog },
  ];

  return (
    <div className={`${scopeClass} ${s.page} page-enter`} data-approved-theme="" dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <header className={s.pageHeader}>
        <div className={s.titleBlock}>
          <div className={s.headerIcon}><PackagePlus size={30} aria-hidden="true" /></div>
          <div>
            <h1 className={s.pageTitle}>{english ? 'Custom & Wholesale Requests' : 'الطلبات المخصصة وطلبات الجملة'}</h1>
            <p className={s.pageSubtitle}>
              {english
                ? 'Requests customers send from the site: custom orders, and quantities for organizations.'
                : 'طلبات يرسلها الزبائن من الموقع: طلبات مخصصة، وكميات للجهات والشركات.'}
            </p>
          </div>
        </div>
        <PrototypeNote english={english} />
      </header>

      <nav className={s.tabs} aria-label={english ? 'Requests page sections' : 'أقسام صفحة الطلبات'}>
        {tabs.map(({ key, icon: Icon, label, variant, current }) => (
          <a
            key={key}
            href={staffVariantHref(base, variant)}
            className={s.tab}
            aria-current={current ? 'page' : undefined}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
              event.preventDefault();
              goToPrototypeHref(staffVariantHref(base, variant));
            }}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </a>
        ))}
      </nav>

      <Suspense fallback={<ListState status="loading" english={english} />}>
        <Variant key={prototype.variant} prototype={prototype} english={english} notify={notify} ui={ui} />
      </Suspense>

      <StaffRequestsBar base={base} prototype={prototype} notify={notify} />
    </div>
  );
}
