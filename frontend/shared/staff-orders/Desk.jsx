import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Inbox, X } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import './desk.css';
import './dispatch.css';

import { DeskContext, useDesk } from './deskContext.js';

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
function Switcher() {
  const { query, change, t, variants } = useDesk();
  const single = variants.length <= 1;
  const move = (offset) => {
    if (single) return;
    if (
      document.querySelector('.od [data-edited=true]') &&
      !window.confirm(
        t('لديك تغييرات غير محفوظة. هل تريد تبديل النسخة؟', 'Switch versions and leave unsaved changes?'),
      )
    )
      return;
    change({ variant: variants[(variants.indexOf(query.variant) + offset + variants.length) % variants.length] });
  };
  useEffect(() => {
    if (single) return undefined;
    function key(event) {
      if (
        event.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.target.closest('input, textarea, select, [contenteditable], [role="tablist"]')
      )
        return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopImmediatePropagation();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const title = {
    A: t('الحالي', 'Current'),
    B: t('السجل', 'Register'),
    D: t('المكتب', 'Desk'),
    G: t('الجدول', 'Ledger'),
  };
  return (
    <nav className="od-switch" dir="ltr" aria-label={t('تبديل النموذج', 'Switch prototype')}>
      {!single ? (
        <button aria-label={t('السابق', 'Previous')} onClick={() => move(-1)}>
          <ArrowLeft aria-hidden="true" size={17} />
        </button>
      ) : null}
      <strong aria-live="polite">
        {query.variant} · <bdi>{title[query.variant]}</bdi>
      </strong>
      {!single ? (
        <button aria-label={t('التالي', 'Next')} onClick={() => move(1)}>
          <ArrowRight aria-hidden="true" size={17} />
        </button>
      ) : null}
    </nav>
  );
}

export default function Desk({ query, change, kit, tabs, choices, children }) {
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
      if (document.querySelector('.od [data-edited=true]')) {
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
        catalog,
        dark,
        theme: preferences.theme,
        variants: choices ?? ['D'],
        t,
        english,
        query,
        change,
        variant: query.variant,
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
        data-layout={query.variant}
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
                    variant:
                      id === 'all-orders'
                        ? 'B'
                        : id === 'orders'
                          ? 'G'
                          : 'D',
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
                    allocation: null,
                    section: null,
                    state: null,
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
        {lightbox && (
          <Dialog
            title={lightbox.name}
            className="od-dialog-photo"
            backLabel={query.open ? t('رجوع', 'Back') : null}
            close={() => setLightbox(null)}
          >
            <img className="slip-full" width="720" height="720" src={lightbox.src} alt={lightbox.name} />
          </Dialog>
        )}
        {import.meta.env.DEV && choices?.length !== 0 && createPortal(<Switcher />, document.body)}
      </div>
    </DeskContext.Provider>
  );
}

export function Dialog({ title, label = title, close, className = '', headerEnd = null, backLabel = null, children }) {
  const ref = useRef(null);
  const { t } = useDesk();
  useEffect(() => {
    const node = ref.current;
    // Unmounting removes the dialog, so focus would fall to <body>; hand it back to the opener.
    const opener = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={['od-dialog', className].filter(Boolean).join(' ')}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className="od-line">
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
          <button
            type="button"
            className="od-control od-dialog-close"
            aria-label={t('إغلاق', 'Close')}
            onClick={close}
          >
            <X aria-hidden="true" size={16} />
          </button>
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
  const { query, change, t } = useDesk();
  if (query.state === 'empty')
    return <State empty={t('لا سجلات بعد. ستظهر الطلبات الجديدة هنا.', 'New records will appear here.')} />;
  if (loading || error || ['loading', 'error'].includes(query.state)) {
    return (
      <State
        loading={loading || query.state === 'loading'}
        error={error || query.state === 'error'}
        retry={() => (query.state ? change({ state: null }) : retry())}
      />
    );
  }
  return children;
}
