import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Inbox } from 'lucide-react';
import LoadFailure from '../LoadFailure.jsx';
import StaffDialogClose from '../StaffDialogClose.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import Tabs from '../ui/Tabs.jsx';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { useStaffDark } from '../useStaffDark.js';
import './desk.css';
import './dispatch.css';

import { DeskContext, useDesk } from './deskContext.js';
import PageHead from '../staffShell/PageHead.jsx';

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
  const dark = useStaffDark(preferences.theme);
  const catalog = useMemo(() => catalogIndex(kit.products), [kit.products]);
  const [lightbox, setLightbox] = useState(null);
  // Live list counts shown on the tabs (owner, round 9); a list reports its filtered count here.
  const [tabCounts, setTabCounts] = useState({});
  const setTabCount = useCallback(
    (id, count) => setTabCounts((current) => (current[id] === count ? current : { ...current, [id]: count })),
    [],
  );
  const english = preferences.language === 'en';
  const t = (ar, en) => (english ? en : ar);
  // An opened order stands beside its list. `?variant=window` shows it as before #404, for the owner to compare.
  const windowed = query.variant === 'window';
  const active = tabs?.some(([id]) => id === query.tab) ? query.tab : tabs?.[0]?.[0];
  const openTab = (id, extra = {}) =>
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
      ...extra,
    });
  return (
    <DeskContext.Provider
      value={{
        ...kit,
        confirmDiscard: draftGuard.confirmDiscard,
        catalog,
        dark,
        theme: preferences.theme,
        t,
        english,
        query,
        change,
        variant,
        windowed,
        activeTab: active,
        openTab,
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
        <PageHead />
        {tabs && (
          <Tabs
            tabs={tabs.map(([id, ar, en]) => ({ id, label: t(ar, en), count: tabCounts[id] }))}
            activeTab={active}
            onChange={(id) => openTab(id)}
            panelId={() => 'desk-panel'}
            tabId={(id) => `desk-tab-${id}`}
            label={t('طلبات العملاء', 'Customer orders')}
          />
        )}
        {tabs ? (
          <div role="tabpanel" id="desk-panel" className="od-tab-panel" aria-labelledby={`desk-tab-${active}`}>
            {children}
          </div>
        ) : children}
        {lightbox ? (
          <Dialog
            title={<bdi>{lightbox.name}</bdi>}
            label={lightbox.name}
            className="od-dialog-photo"
            backLabel={query.open && (windowed || variant === 'D') ? t('رجوع', 'Back') : null}
            close={() => setLightbox(null)}
          >
            <img className="slip-full" width="720" height="720" src={lightbox.src} alt={lightbox.name} />
          </Dialog>
        ) : null}
      </div>
    </DeskContext.Provider>
  );
}

function holds(node, { clientX: x, clientY: y }) {
  const box = node.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

/** Opens the dialog and returns how to close it. */
function openModal(node, returnFocus, sheet) {
  // Unmounting removes the dialog, so focus would fall to <body>; hand it back to the opener.
  const opener = returnFocus?.current ?? document.activeElement;
  node.showModal();
  // The first thing read is which record this is, not one of its buttons. A link to one of its pieces goes to that piece.
  if (sheet) (node.querySelector('[data-linked]') ?? node).focus();
  // A window with a form is opened to fill it.
  else node.querySelector(':scope > form :is(input, select, textarea)')?.focus();
  return () => {
    node.close();
    const back = (sheet && returnFocus?.current) || opener;
    if (back?.isConnected) back.focus();
  };
}

/**
 * @param sheet — stands at the end side over its list, full screen on a phone, and a press on the list closes it
 * @param returnFocus — a ref to the control that gets the focus back, when a link or a draft decision opened the
 *   dialog. A sheet moves on to other rows while it is open, so it is asked again on closing.
 */
export function Dialog({
  title,
  label = title,
  close,
  className = '',
  headerEnd = null,
  backLabel = null,
  returnFocus = null,
  sheet = false,
  children,
}) {
  const ref = useRef(null);
  const { t } = useDesk();
  // A link can draw an order together with a window inside it (`?open=refuse`), and React runs the inner effects first.
  // The sheet opens one phase earlier, or it would lie on top of that window.
  useLayoutEffect(() => (sheet ? openModal(ref.current, returnFocus, sheet) : undefined), [returnFocus, sheet]);
  useEffect(() => (sheet ? undefined : openModal(ref.current, returnFocus, sheet)), [returnFocus, sheet]);
  return (
    <dialog
      ref={ref}
      className={['od-dialog', sheet && 'od-sheet', className].filter(Boolean).join(' ')}
      aria-label={label}
      tabIndex={sheet ? -1 : undefined}
      onClick={sheet ? (event) => {
        // The veil belongs to the dialog itself; its content covers all of its box.
        if (event.target === ref.current && !holds(ref.current, event)) close();
      } : undefined}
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
          {sheet ? title : <strong>{title}</strong>}
        </div>
        <div className="od-actions">
          {headerEnd}
          <StaffDialogClose label={t('إغلاق', 'Close')} onClose={close} />
        </div>
      </header>
      {children}
    </dialog>
  );
}

/** @param {boolean | Error} [error] — the failed request's error adds the reason. */
export function State({ loading, error, empty, retry, compact, children }) {
  const { t, english } = useDesk();
  if (error && !loading) {
    return (
      <LoadFailure
        compact={compact}
        title={t('تعذّر تحميل السجل', 'Could not load records')}
        cause={error === true ? undefined : apiErrorMessage(error, { lang: english ? 'en' : 'ar' })}
        onRetry={retry}
      />
    );
  }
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
        {loading ? t('جارٍ تحميل السجل…', 'Loading records…') : empty || t('لا توجد نتائج', 'No results')}
      </strong>
      {children}
    </div>
  );
}

export function Resource({ loading, error, retry, children }) {
  if (loading || error) return <State loading={loading} error={error} retry={retry} />;
  return children;
}
