// PROTOTYPE ONLY (#244). The «الطلبات الخاصة وطلبات الجملة» page that variants B and C
// add to the sidebar. The header repeats the navy header approved in #86 (shared
// ProductsHubChrome); the body is the variant's own layout.

import { lazy, Suspense } from 'react';
import { PackagePlus } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { ListState, PrototypeNote, scopeClass } from './RequestParts.jsx';
import StaffRequestsBar from './StaffRequestsBar.jsx';
import { useStaffRequestsPrototype } from './useRequestsPrototype.js';
import '../approvedRestockTheme.css';
import s from './SpecialRequestsPage.module.css';

const VARIANTS = {
  B: lazy(() => import('./RequestsVariantB.jsx')),
  C: lazy(() => import('./RequestsVariantC.jsx')),
};

const FALLBACK = { variant: 'B', state: 'ok', requestKey: null, fromUrl: false };

/**
 * @param ui the host app's kit: `{ Button, Badge }`
 * @param notify the host app's toast
 */
export default function SpecialRequestsPage({ ui, notify }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const remembered = useStaffRequestsPrototype();
  // Variant A lives in Messages; this page shows B unless C is open.
  const prototype = remembered && remembered.variant !== 'A' ? remembered : { ...FALLBACK, ...remembered, variant: 'B' };
  const Variant = VARIANTS[prototype.variant];

  return (
    <div className={`${scopeClass} ${s.page} page-enter`} data-approved-theme="" dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <header className={s.pageHeader}>
        <div className={s.titleBlock}>
          <div className={s.headerIcon}><PackagePlus size={30} aria-hidden="true" /></div>
          <div>
            <h1 className={s.pageTitle}>{english ? 'Special & Wholesale Requests' : 'الطلبات الخاصة وطلبات الجملة'}</h1>
            <p className={s.pageSubtitle}>
              {english
                ? 'Requests customers send from the site: products made to their specification, and quantities for organizations.'
                : 'طلبات يرسلها الزبائن من الموقع: منتجات بمواصفاتهم، وكميات للجهات والشركات.'}
            </p>
          </div>
        </div>
        <PrototypeNote english={english} />
      </header>

      <Suspense fallback={<ListState status="loading" english={english} />}>
        <Variant prototype={prototype} english={english} notify={notify} ui={ui} />
      </Suspense>

      <StaffRequestsBar base={import.meta.env.BASE_URL} prototype={prototype} notify={notify} />
    </div>
  );
}
