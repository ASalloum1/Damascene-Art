import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Bell, Check, ChevronDown, ChevronLeft, Languages, LogOut, Menu, Monitor, Moon, Search, Sun, UserRound, X } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { profileInitials } from '../staffProfile.mjs';
import Avatar from '../staffProfile/Avatar.jsx';
import useSteadyNumbers from '../useSteadyNumbers.js';
import { hasDraft } from '../staff-orders/useDraftNavigation.js';
import { StoreName } from '../StoreBrand.jsx';
import PageLink from './PageLink.jsx';
import StaffLogo from './StaffLogo.jsx';
import NotificationPage from './NotificationPage.jsx';
import { NotificationPreview } from './Notifications.jsx';
import { HeadSlot } from './PageHead.jsx';
import { groupMenu, PAGE_ICONS } from './menuGroups.js';
import { forgetRecent } from './quickSearch.mjs';
import s from './StaffShell.module.css';

const loadQuickSearch = () => import('./QuickSearch.jsx');
const QuickSearch = lazy(loadQuickSearch);

function Brand() {
  return <strong className={s.brand}><StaffLogo className={s.logo} /><span><StoreName /></span></strong>;
}

function Destinations({ ui }) {
  const { active, navigate, t, items, badges, formatNumber } = ui;
  const prefix = useId();
  function followDestination(id) {
    // The section link omits the open task and its query. Keep both while editing.
    if (id === active && hasDraft()) return;
    navigate(id);
  }

  return groupMenu(items).map((group) => (
    <div key={group.id} className={s.group} role={group.ar ? 'group' : undefined} aria-label={group.ar ? t(group.ar, group.en) : undefined}>
      {group.ar ? <p className={s.groupName} aria-hidden="true"><span>{t(group.ar, group.en)}</span></p> : null}
      {group.items.map(({ id, slug, label, labelEn, badge, badgeHint, badgeHintEn }) => {
        const Glyph = PAGE_ICONS[id];
        const name = t(label, labelEn);
        const count = badges[badge || id];
        const hint = count > 0 ? [t(badgeHint, badgeHintEn), formatNumber(count)].filter(Boolean).join(': ') : '';
        const hintId = hint ? `${prefix}-${id}-badge` : undefined;
        return (
          <PageLink key={id} page={id} slug={slug} navigate={followDestination} className={s.destination}
            aria-current={active === id ? 'page' : undefined} aria-label={name} aria-describedby={hintId}>
            <Glyph size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>{name}</span>
            {count > 0 ? <b className="centred-digits" title={hint}><bdi dir="ltr">{formatNumber(count)}</bdi></b> : null}
            {hint ? <span id={hintId} className="visually-hidden">{hint}</span> : null}
          </PageLink>
        );
      })}
    </div>
  ));
}

function revealCurrent(container) {
  container.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
}

function Navigation({ ui }) {
  const { t, restMenu } = ui;
  const drawer = useRef(null);
  const rail = useRef(null);
  const label = t('القائمة الرئيسية', 'Main navigation');
  useEffect(() => {
    revealCurrent(rail.current);
  }, [ui.active]);

  return (
    <>
      <div className={s.rail} ref={rail} onPointerEnter={event => revealCurrent(event.currentTarget)}
        onClick={event => { if (event.detail > 0 && event.target.closest('a')) restMenu(); }}>
        <Brand />
        <nav aria-label={label}><Destinations ui={ui} /></nav>
      </div>
      <button type="button" className={s.menu} aria-label={t('فتح القائمة', 'Open menu')}
        onClick={() => { drawer.current.showModal(); revealCurrent(drawer.current); }}><Menu /></button>
      <dialog className={s.drawer} ref={drawer} aria-label={label}
        onClick={event => { if (event.target === drawer.current) drawer.current.close(); }}>
        <div>
          <div className={s.drawerHead}>
            <Brand />
            <button type="button" aria-label={t('إغلاق', 'Close')} onClick={() => drawer.current.close()}><X /></button>
          </div>
          <nav aria-label={label}><Destinations ui={{ ...ui, navigate(id) { drawer.current.close(); ui.navigate(id); } }} /></nav>
        </div>
      </dialog>
    </>
  );
}

function Account({ ui }) {
  const { t, identity, role, logout, navigate, fail } = ui;
  const [pending, setPending] = useState(false);
  const [submenu, setSubmenu] = useState(null);
  const name = identity.name || role || '';
  const branch = identity.role === 'store-manager' ? identity.store : null;
  const panel = useRef(null);
  async function signOut() {
    setPending(true);
    try {
      if (await logout() !== false) {
        forgetRecent(identity);
        return;
      }
    } catch (error) {
      console.error('Account.signOut: sign-out request failed', { status: error?.status });
    } finally {
      setPending(false);
    }
    panel.current?.hidePopover();
    fail(t('تعذّر تسجيل الخروج، أعد المحاولة.', 'Could not sign out. Try again.'));
  }
  return (
    <>
      <button type="button" className={s.account} popoverTarget="staff-account" aria-label={t('قائمة الحساب', 'Account menu')}>
        <Avatar url={identity.photo} initials={profileInitials({ first_name: name, last_name: name.trim().split(/\s+/)[1] })} />
        <span><bdi>{name}</bdi><small>{branch ? <bdi>{branch}</bdi> : role}</small></span><ChevronDown size={16} />
      </button>
      <div id="staff-account" ref={panel} popover="auto" className={s.accountPanel} role="group" aria-label={t('قائمة الحساب', 'Account menu')}
        onToggle={event => { if (event.newState === 'closed') setSubmenu(null); }}>
        <div className={s.mobileIdentity}>
          <strong><bdi>{name}</bdi></strong>{branch ? null : <small>{role}</small>}
        </div>
        {branch ? <small>{role}</small> : null}
        {identity.store ? <small><bdi>{identity.store}</bdi></small> : null}
        <PageLink page="profile" navigate={id => { panel.current.hidePopover(); navigate(id); }}>
          <UserRound size={18} />{t('الملف الشخصي', 'Profile')}
        </PageLink>
        <div className={s.accountPreferences} onBlur={event => {
          // Keep the second row in place between touch focus and click.
          if (!event.currentTarget.contains(event.relatedTarget)) setSubmenu(null);
        }}>
          <PreferenceRow name="language" label={t('اللغة', 'Language')} options={{ ar: [Languages, 'العربية'], en: [Languages, 'English'] }}
            submenu={submenu} setSubmenu={setSubmenu} panel={panel} />
          <PreferenceRow name="theme" label={t('المظهر', 'Appearance')} options={themeOptions(t)}
            submenu={submenu} setSubmenu={setSubmenu} panel={panel} />
        </div>
        <button type="button" onClick={signOut} disabled={pending}>
          <LogOut size={18} />{t('تسجيل الخروج', 'Sign out')}
        </button>
      </div>
    </>
  );
}

function themeOptions(t) {
  return {
    system: [Monitor, t('النظام', 'System')],
    light: [Sun, t('فاتح', 'Light')],
    dark: [Moon, t('داكن', 'Dark')],
  };
}

function PreferenceRow({ name, label, options, submenu, setSubmenu, panel }) {
  const { preferences, setPreference } = useAuthPreferences();
  const trigger = useRef(null);
  const current = preferences[name];
  const [Glyph, value] = options[current];
  const expanded = submenu?.name === name;
  const id = 'staff-preference-' + name;
  return (
    <div className={s.preferenceRow}
      onPointerEnter={event => {
        if (event.pointerType === 'mouse' && !expanded && window.matchMedia('(min-width: 500px) and (min-height: 540px)').matches) {
          setSubmenu({ name, hover: true });
        }
      }}
      onPointerLeave={event => {
        if (event.pointerType === 'mouse' && submenu?.hover && !event.currentTarget.querySelector(':focus-visible')) setSubmenu(null);
      }}
      onKeyDown={event => {
        if (submenu && event.key === 'Escape') {
          event.preventDefault();
          setSubmenu(null);
          trigger.current.focus();
        }
      }}>
      <button ref={trigger} type="button" aria-expanded={expanded} aria-controls={id}
        onClick={() => setSubmenu(expanded && !submenu.hover ? null : { name })}>
        <Glyph size={18} aria-hidden="true" />{label}: {value}
        <ChevronLeft size={16} aria-hidden="true" className={s.preferenceArrow} />
      </button>
      <div id={id} role="group" aria-label={label} hidden={!expanded} className={s.preferenceOptions}>
        {Object.entries(options).map(([key, [Icon, text]]) => (
          <button key={key} type="button" lang={name === 'language' ? key : undefined}
            aria-pressed={current === key} onClick={() => {
              panel.current.hidePopover();
              setPreference(name, key);
            }}>
            {name === 'theme' ? <Icon size={18} aria-hidden="true" /> : null}
            {text}
            {current === key ? <Check size={16} aria-hidden="true" className={s.preferenceCheck} /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

function Alerts({ ui }) {
  const { feed, formatNumber, t } = ui;
  const count = feed.unreadCount;
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  const label = t('الإشعارات', 'Notifications');
  return (
    <>
      <button type="button" className={s.bell} popoverTarget="staff-alerts" aria-haspopup="dialog"
        aria-label={label + ' (' + formatNumber(count) + ')'} onClick={() => {
          if (!panel.current.matches(':popover-open')) void feed.refresh();
        }}>
        <Bell size={21} />
        {count > 0 ? <b className="centred-digits"><bdi dir="ltr">{formatNumber(count)}</bdi></b> : null}
      </button>
      <div id="staff-alerts" ref={panel} popover="auto" className={s.alertPanel}
        onBeforeToggle={event => setOpen(event.newState === 'open')}
        role={open ? 'dialog' : undefined} aria-label={t('لوحة الإشعارات', 'Notifications panel')}>
        {open ? <NotificationPreview ui={ui} close={() => panel.current.hidePopover()} /> : null}
      </div>
    </>
  );
}

const SEARCH_KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';

function SearchButton({ ui }) {
  const { t, openSearch } = ui;
  return (
    <button type="button" className={s.find} data-testid="quick-search-open" aria-label={t('بحث سريع', 'Quick search')} aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K" onClick={openSearch} onPointerEnter={loadQuickSearch}>
      <Search size={18} strokeWidth={1.75} aria-hidden="true" /><span>{t('بحث', 'Search')}</span><kbd dir="ltr">{SEARCH_KEY}</kbd>
    </button>
  );
}

/** Ctrl+K from anywhere on the page. The key is read by its place, so it works while the keyboard writes Arabic. */
function useQuickSearch() {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const cameFrom = useRef(null);
  const show = useCallback(() => {
    cameFrom.current = document.activeElement;
    // An open menu of the bar would lie over the search.
    document.querySelector('header [popover]:popover-open')?.hidePopover();
    setUsed(true);
    setOpen(true);
  }, []);
  useEffect(() => {
    function onKey(event) {
      if (event.code !== 'KeyK' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (open) setOpen(false);
      // A window with a form or a question goes first.
      else if (!document.querySelector('dialog:modal, [role=dialog][aria-modal=true], [role=alertdialog]')) show();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, show]);
  return { open, used, cameFrom, show, close: useCallback(() => setOpen(false), []) };
}

function ShellHeader({ ui }) {
  return (
    <header className={s.header}>
      <Navigation ui={ui} />
      <SearchButton ui={ui} />
      <div className={s.controls}><Alerts ui={ui} /><Account ui={ui} /></div>
    </header>
  );
}

// The header is rebuilt with each address, so its keys and its menu state live out here.
const PAGE_KEYS = { PageDown: 1, PageUp: -1, End: Infinity, Home: -Infinity };

/** After a press the menu gets out of the way, and opens again when the pointer comes back to it. */
function useRestingMenu() {
  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (!resting) return undefined;
    const wake = event => { if (!event.target.closest?.('.' + s.rail)) setResting(false); };
    document.addEventListener('pointermove', wake);
    return () => document.removeEventListener('pointermove', wake);
  }, [resting]);
  return [resting, () => setResting(true)];
}

export default function StaffShell({ children, identity = {}, navigationKey, showToast, search, ...props }) {
  const { preferences } = useAuthPreferences();
  const t = (ar, en) => preferences.language === 'en' ? en : ar;
  const role = {
    admin: t('مدير المتاجر', 'Stores Manager'),
    'store-manager': t('مدير متجر', 'Store manager'),
    'online-manager': t('مدير متجر إلكتروني', 'Online manager'),
  }[identity.role];
  const [resting, restMenu] = useRestingMenu();
  const finder = useQuickSearch();
  useSteadyNumbers();
  const ui = { ...props, identity, t, role, restMenu, openSearch: finder.show, fail: message => showToast({ message, type: 'error' }) };
  const main = useRef(null);
  const body = useRef(null);
  const [headSlot, setHeadSlot] = useState(null);
  const head = useMemo(() => ({ slot: headSlot, title: props.title }), [headSlot, props.title]);
  const shownKey = useRef(navigationKey);
  useEffect(() => {
    if (shownKey.current === navigationKey) return;
    shownKey.current = navigationKey;
    // The header is rebuilt with each address, so the link just followed is gone and nothing has the
    // focus. Give it to the page, whose name a screen reader then says. A field, a filter or a dialog
    // that still has the focus keeps it.
    if (document.activeElement === document.body) main.current.focus({ preventScroll: true });
  }, [navigationKey]);
  // The page scrolls under its head, so the keys of a reader whose focus is on the page itself or in its head
  // would find nothing to scroll.
  function scrollByKeys(event) {
    const { target, currentTarget, key } = event;
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || body.current.contains(target)) return;
    if (key in PAGE_KEYS && target.matches('input, select, textarea')) return;
    const onPage = target === currentTarget ? { ArrowDown: .06, ArrowUp: -.06, ' ': event.shiftKey ? -1 : 1 } : {};
    const step = PAGE_KEYS[key] ?? onPage[key];
    if (!step) return;
    event.preventDefault();
    const { clientHeight, scrollHeight } = body.current;
    body.current.scrollBy({ top: Math.max(-scrollHeight, Math.min(scrollHeight, step * clientHeight * .875)) });
  }
  return (
    <div className={s.shell} data-role={ui.identity.role} data-menu={resting ? 'resting' : undefined}>
      <a className={s.skip} href="#main-content">{t('تخطّ إلى المحتوى', 'Skip to content')}</a>
      <ShellHeader key={navigationKey} ui={ui} />
      <main id="main-content" ref={main} tabIndex={-1} aria-label={ui.title} className={s.main} onKeyDown={scrollByKeys}>
        <div className={s.head} data-staff-page-head="" ref={setHeadSlot}>
          {/* The open page writes its name here (PageHead). */}
        </div>
        <div className={s.content} ref={body} data-page-body="">
          <HeadSlot value={head}>
            {ui.active === 'notifications' ? <NotificationPage ui={ui} /> : children}
          </HeadSlot>
        </div>
      </main>
      {finder.used ? <Suspense fallback={null}><QuickSearch open={finder.open} close={finder.close} cameFrom={finder.cameFrom} ui={ui} {...search} /></Suspense> : null}
    </div>
  );
}
