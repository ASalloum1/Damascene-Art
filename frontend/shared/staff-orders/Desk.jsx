import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, Inbox, X } from 'lucide-react';
import StaffDialogClose from '../StaffDialogClose.jsx';
import { useAuthPreferences } from '../authPreferencesContext.js';
import './desk.css';
import './dispatch.css';

import { DeskContext, useDesk } from './deskContext.js';
import { hasDraft } from './useDraftNavigation.js';

const scheme = matchMedia('(prefers-color-scheme: dark)');
function watchScheme(callback) {
  scheme.addEventListener('change', callback);
  return () => scheme.removeEventListener('change', callback);
}
function catalogIndex(products = []) {
  const index = new Map();
  for (const product of products) {
    index.set(product.id, product);
    // Tasks expose only the snapshot name. Never guess between duplicate names.
    index.set(product.name, index.has(product.name) ? null : product);
  }
  return index;
}

export default function Desk({ draftGuard, query, change, kit, tabs, variant, children }) {
  const { preferences } = useAuthPreferences();
  const systemDark = useSyncExternalStore(watchScheme, () => scheme.matches);
  const catalog = useMemo(() => catalogIndex(kit.products), [kit.products]);
  const [lightbox, setLightbox] = useState(null);
  // Live list counts shown on the tabs (owner, round 9); a list reports its filtered count here.
  const [tabCounts, setTabCounts] = useState({});
  const setTabCount = useCallback(
    (id, count) => setTabCounts((current) => (current[id] === count ? current : { ...current, [id]: count })),
    [],
  );
  const dark = preferences.theme === 'dark' || (preferences.theme === 'system' && systemDark);
  const english = preferences.language === 'en';
  const t = (ar, en) => (english ? en : ar);
  useEffect(() => {
    function warn(event) {
      if (hasDraft()) {
        event.preventDefault();
        event.returnValue = true;
      }
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const active = query.tab || tabs?.[0]?.[0];
  return (
    <DeskContext.Provider
      value={{
        ...kit,
        confirming: draftGuard.confirming,
        confirmDiscard: draftGuard.confirmDiscard,
        catalog,
        dark,
        theme: preferences.theme,
        t,
        english,
        query,
        change,
        variant,
        activeTab: active,
        setTabCount,
        lightbox,
        openPhoto: (src, name) => setLightbox({ src, name }),
        closePhoto: () => setLightbox(null),
      }}
    >
      <div
        className="od"
        data-appearance={preferences.theme}
        data-dark={dark}
        dir={english ? 'ltr' : 'rtl'}
        data-layout={variant}
      >
        {tabs && (
          <nav className={kit.tabs.tabBar} aria-label={t('طلبات الزبائن', 'Customer orders')}>
            {tabs.map(([id, ar, en]) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === active}
                className={[kit.tabs.tabBtn, id === active ? kit.tabs.tabActive : ''].join(' ')}
                onClick={() =>
                  change({
                    tab: id,
                    q: null,
                    status: null,
                    customer: null,
                    find: null,
                    store: null,
                    payment: null,
                    dateMode: null,
                    dateDay: null,
                    dateMonth: null,
                    dateFrom: null,
                    dateTo: null,
                    sort: null,
                    direction: null,
                    open: null,
                    order: null,
                    orderId: null,
                    allocationId: null,
                    allocation: null,
                    section: null,
                    invoice: null,
                    receipt: null,
                  })
                }
              >
                {t(ar, en)}
                {tabCounts[id] != null ? (
                  <span className="od-tab-count" data-active={id === active}>
                    {tabCounts[id]}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>
        )}
        {children}
        {draftGuard.confirming ? (
          <DiscardDialog answer={draftGuard.answer} />
        ) : lightbox && (
          <Dialog
            title={<bdi>{lightbox.name}</bdi>}
            label={lightbox.name}
            className="od-dialog-photo"
            CloseButton={PhotoClose}
            backLabel={query.open ? t('رجوع', 'Back') : null}
            close={() => setLightbox(null)}
          >
            <img className="slip-full" width="720" height="720" src={lightbox.src} alt={lightbox.name} />
          </Dialog>
        )}
      </div>
    </DeskContext.Provider>
  );
}

function PhotoClose({ label, onClose }) {
  return (
    <button type="button" className="od-control od-dialog-close" aria-label={label} onClick={onClose}>
      <X aria-hidden="true" size={16} />
    </button>
  );
}

function DiscardDialog({ answer }) {
  const { t, ConfirmModal, dark } = useDesk();
  return (
    <ConfirmModal
      isOpen
      focusCancel
      size="discard"
      theme={dark ? 'dark' : 'light'}
      title={t('تغييرات غير محفوظة', 'Unsaved changes')}
      message={t('لديك تغييرات غير محفوظة. هل تريد تجاهلها؟', 'Discard your unsaved changes?')}
      cancelLabel={t('متابعة التعديل', 'Keep editing')}
      confirmLabel={t('تجاهل التغييرات', 'Discard changes')}
      closeLabel={t('إغلاق', 'Close')}
      onClose={() => answer(false)}
      onConfirm={() => answer(true)}
    />
  );
}

export function Dialog({
  title,
  label = title,
  close,
  className = '',
  headerEnd = null,
  CloseButton = StaffDialogClose,
  backLabel = null,
  returnFocus = null,
  children,
}) {
  const ref = useRef(null);
  const { t } = useDesk();
  useEffect(() => {
    const node = ref.current;
    // Unmounting removes the dialog, so focus would fall to <body>; hand it back to the opener.
    // `returnFocus` names the opener when a link or a draft decision opened the dialog instead.
    const opener = returnFocus?.current ?? document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [returnFocus]);
  return (
    <dialog
      ref={ref}
      className={['od-dialog', className].filter(Boolean).join(' ')}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        // React bubbles this non-bubbling event to an enclosing Dialog; Escape closes only the top one.
        event.stopPropagation();
        close();
      }}
    >
      <header className="od-line" data-staff-dialog-header="accent">
        <div className="od-actions">
          {backLabel ? (
            <button type="button" className="od-control od-dialog-back" onClick={close}>
              <ArrowRight aria-hidden="true" size={15} />
              <span>{backLabel}</span>
            </button>
          ) : null}
          <strong>{title}</strong>
        </div>
        <div className="od-actions">
          {headerEnd}
          <CloseButton label={t('إغلاق', 'Close')} onClose={close} />
        </div>
      </header>
      {children}
    </dialog>
  );
}

export function State({ loading, error, empty, retry }) {
  const { t, Button } = useDesk();
  return (
    <div className="od-state" role="status">
      {loading ? (
        <div className="od-skeleton" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      ) : (
        <Inbox size={28} aria-hidden="true" />
      )}
      <strong>
        {loading
          ? t('جارٍ تحميل السجل…', 'Loading records…')
          : error
            ? t('تعذّر تحميل السجل', 'Could not load records')
            : empty || t('لا توجد نتائج', 'No results')}
      </strong>
      {error && (
        <Button variant="outline" onClick={retry}>
          {t('إعادة المحاولة', 'Try again')}
        </Button>
      )}
    </div>
  );
}

export function Resource({ loading, error, retry, children }) {
  if (loading || error) return <State loading={loading} error={error} retry={retry} />;
  return children;
}
