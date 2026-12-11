// PROTOTYPE ONLY (#244). The admin's «الطلبات المخصصة وطلبات الجملة» page: the board
// (variant C, approved). The header repeats the navy header approved
// in #86 (shared ProductsHubChrome); the body is the variant's own layout.

import { lazy, Suspense } from 'react';
import { PackagePlus } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { ListState, PrototypeNote, scopeClass } from './RequestParts.jsx';
import StaffRequestsBar from './StaffRequestsBar.jsx';
import { BOARD_VARIANT, useStaffRequestsPrototype } from './useRequestsPrototype.js';
import '../approvedRestockTheme.css';
import s from './SpecialRequestsPage.module.css';

const VARIANTS = {
  C: lazy(() => import('./RequestsVariantC.jsx')),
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
  const base = import.meta.env.BASE_URL;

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

      <Suspense fallback={<ListState status="loading" english={english} />}>
        <Variant key={prototype.variant} prototype={prototype} english={english} notify={notify} ui={ui} />
      </Suspense>

      <StaffRequestsBar base={base} prototype={prototype} notify={notify} />
    </div>
  );
}
