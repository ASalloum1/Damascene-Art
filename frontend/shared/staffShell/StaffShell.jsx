import { useEffect, useId, useRef, useState } from 'react';
import { Bell, Check, ChevronDown, ChevronLeft, Languages, LogOut, Menu, Monitor, Moon, Sun, UserRound, X } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { profileInitials } from '../staffProfile.mjs';
import { hasDraft } from '../staff-orders/useDraftNavigation.js';
import { StoreName } from '../StoreBrand.jsx';
import PageLink from './PageLink.jsx';
import StaffLogo from './StaffLogo.jsx';
import { NotificationPage, NotificationPreview } from './Notifications.jsx';
import s from './StaffShell.module.css';

function Brand() {
  return <strong className={s.brand}><StaffLogo className={s.logo} /><span><StoreName /></span></strong>;
}

function Destinations({ ui }) {
  const { active, navigate, t, items, badges, formatNumber, MenuIcon } = ui;
  const prefix = useId();
  function followDestination(id) {
    // The section link omits the open task and its query. Keep both while editing.
    if (id === active && hasDraft()) return;
    navigate(id);
  }

  return items.map(({ id, slug, label, labelEn, icon: Glyph, badge, badgeHint, badgeHintEn }) => {
    const name = t(label, labelEn);
    const count = badges[badge || id];
    const hint = count > 0 ? [t(badgeHint, badgeHintEn), formatNumber(count)].filter(Boolean).join(': ') : '';
    const hintId = hint ? `${prefix}-${id}-badge` : undefined;
    return (
      <PageLink key={id} page={id} slug={slug} navigate={followDestination} className={s.destination}
        aria-current={active === id ? 'page' : undefined} aria-label={name} aria-describedby={hintId}>
        {MenuIcon ? <MenuIcon name={Glyph} size={25} className={s.railIcon} /> : <Glyph size={22} aria-hidden="true" />}
        <span>{name}</span>
        {count > 0 ? <b className="centred-digits" title={hint}><bdi dir="ltr">{formatNumber(count)}</bdi></b> : null}
        {hint ? <span id={hintId} className="visually-hidden">{hint}</span> : null}
      </PageLink>
    );
  });
}

function revealCurrent(container) {
  container.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
}

function Navigation({ ui }) {
  const { t } = ui;
  const drawer = useRef(null);
  const rail = useRef(null);
  const label = t('القائمة الرئيسية', 'Main navigation');
  useEffect(() => {
    revealCurrent(rail.current);
  }, [ui.active]);

  return (
    <>
      <div className={s.rail} ref={rail}
        onPointerEnter={event => revealCurrent(event.currentTarget)}>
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
  const panel = useRef(null);
  async function signOut() {
    setPending(true);
    try {
      if (await logout() !== false) return;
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
        <b><bdi>{profileInitials({ first_name: name, last_name: name.trim().split(/\s+/)[1] })}</bdi></b>
        <span><bdi>{name}</bdi><small>{role}</small></span><ChevronDown size={16} />
      </button>
      <div id="staff-account" ref={panel} popover="auto" className={s.accountPanel} role="group" aria-label={t('قائمة الحساب', 'Account menu')}
        onToggle={event => { if (event.newState === 'closed') setSubmenu(null); }}>
        <div className={s.mobileIdentity}>
          <strong><bdi>{name}</bdi></strong><small>{role}</small>
        </div>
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

function TimelineHeader({ ui }) {
  return (
    <header className={s.header}>
      <Navigation ui={ui} />
      <div className={s.title}>
        <strong>{ui.title}</strong>
      </div>
      <div className={s.controls}>
        <Alerts ui={ui} /><Account ui={ui} />
      </div>
    </header>
  );
}

export default function StaffShell({ children, contentClass = '', identity = {}, navigationKey, showToast, ...props }) {
  const { preferences } = useAuthPreferences();
  const t = (ar, en) => preferences.language === 'en' ? en : ar;
  const role = {
    admin: t('مدير المتاجر', 'Stores Manager'),
    'store-manager': t('مدير متجر', 'Store manager'),
    'online-manager': t('مدير متجر إلكتروني', 'Online manager'),
  }[identity.role];
  const ui = { ...props, identity, t, role, fail: message => showToast({ message, type: 'error' }) };
  const main = useRef(null);
  const shownKey = useRef(navigationKey);
  useEffect(() => {
    if (shownKey.current === navigationKey) return;
    shownKey.current = navigationKey;
    // The header is rebuilt with each address, so the link just followed is gone and nothing has the
    // focus. Give it to the page, whose name a screen reader then says. A field, a filter or a dialog
    // that still has the focus keeps it.
    if (document.activeElement === document.body) main.current.focus({ preventScroll: true });
  }, [navigationKey]);
  return (
    <div className={s.shell} data-role={ui.identity.role}>
      <a className={s.skip} href="#main-content">{t('تخطّ إلى المحتوى', 'Skip to content')}</a>
      <TimelineHeader key={navigationKey} ui={ui} />
      <main id="main-content" ref={main} tabIndex={-1} aria-label={ui.title} className={contentClass + ' ' + s.content}>
        {ui.active === 'notifications' ? <NotificationPage ui={ui} /> : children}
      </main>
    </div>
  );
}
