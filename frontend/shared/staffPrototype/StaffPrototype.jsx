import { useEffect, useRef, useState } from 'react';
import { Bell, Box, ChevronDown, ChevronLeft, ChevronRight, LogOut, Menu, Monitor, Moon, Sun, UserRound, X } from 'lucide-react';
import { ChartNoAxesCombined, LayoutGrid, MessagesSquare, ShoppingBag } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { profileInitials, profileMemberSince } from '../staffProfile.mjs';
import { previewUrl, variants } from './routes.mjs';
import { NotificationPage, NotificationPreview } from './Notifications.jsx';
import s from './StaffPrototype.module.css';

function Switcher({ variant, t }) {
  const index = variants.indexOf(variant);
  const names = {
    a: t('التسلسل الزمني', 'Timeline'),
    b: t('صندوق الوارد', 'Inbox'),
    c: t('حسب النوع', 'Topics'),
  };
  const url = (offset) => previewUrl(window.location.href, variants[(index + offset + variants.length) % variants.length]);

  useEffect(() => {
    function cycle(event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || event.target.closest('input, textarea, select, [contenteditable], [role="tablist"], dialog, [popover]')
        || document.querySelector('dialog[open], :popover-open')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        window.location.assign(url(event.key === 'ArrowLeft' ? -1 : 1));
      }
    }
    window.addEventListener('keydown', cycle);
    return () => window.removeEventListener('keydown', cycle);
  });

  return (
    <nav className={s.switcher} dir="ltr" aria-label={t('تبديل التصميم', 'Switch design')}>
      <a href={url(-1)} aria-label={t('التصميم السابق', 'Previous design')}><ChevronLeft /></a>
      <b>{variant.toUpperCase()}</b><span dir="auto">{names[variant]}</span>
      <a href={url(1)} aria-label={t('التصميم التالي', 'Next design')}><ChevronRight /></a>
    </nav>
  );
}

function Brand({ t }) {
  return <strong className={s.brand}><Box size={26} aria-hidden="true" /><span>{t('الفن الدمشقي', 'Damascene Art')}</span></strong>;
}

function Destinations({ ui, items = ui.items }) {
  const { active, navigate, t, badges, formatNumber, MenuIcon } = ui;
  return items.map(({ id, label, labelEn, icon: Glyph, badge, badgeHint, badgeHintEn }) => {
    const name = t(label, labelEn);
    const count = badges[badge || id];
    const hint = count > 0 ? [t(badgeHint, badgeHintEn), formatNumber(count)].filter(Boolean).join(' ') : '';
    return (
      <button key={id} type="button" className={s.destination} aria-current={active === id ? 'page' : undefined}
        aria-label={hint ? name + ' (' + hint + ')' : name} onClick={() => navigate(id)}>
        {MenuIcon ? <MenuIcon name={Glyph} size={21} /> : <Glyph size={21} aria-hidden="true" />}
        <span>{name}</span>
        {count > 0 ? <b title={hint} dir="ltr">{formatNumber(count)}</b> : null}
      </button>
    );
  });
}

function Directory({ ui }) {
  const { t, items } = ui;
  const [query, setQuery] = useState('');
  const matches = items.filter(item => t(item.label, item.labelEn).toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className={s.directory}>
      <input type="search" autoComplete="off" name="destination" placeholder={t('بحث في القائمة…', 'Search navigation…')}
        aria-label={t('بحث في القائمة', 'Search navigation')} value={query} onChange={event => setQuery(event.target.value)} />
      {matches.length ? <Destinations ui={ui} items={matches} /> : <p role="status">{t('لا توجد نتائج', 'No results')}</p>}
    </div>
  );
}

function Sections({ ui }) {
  const { t, items, active } = ui;
  const groups = [
    [LayoutGrid, t('الإدارة', 'Manage')],
    [ShoppingBag, t('المبيعات', 'Sales')],
    [ChartNoAxesCombined, t('المالية', 'Finance')],
    [MessagesSquare, t('التواصل', 'Outreach')],
  ];
  function groupOf({ id }) {
    if (['orders', 'online-orders', 'special-requests', 'order-fulfillment-tasks', 'pos', 'coupons'].includes(id)) return 1;
    if (['daily-log', 'reports', 'expenses-vendors', 'treasury-management'].includes(id)) return 2;
    if (['messages', 'reviews', 'marketing-scene'].includes(id)) return 3;
    return 0;
  }
  const [selected, setSelected] = useState(() => groupOf({ id: active }));
  return (
    <div className={s.sections}>
      <div>
        {groups.map(([Glyph, name], index) => (
          <button type="button" key={index} aria-pressed={selected === index}
            onMouseEnter={() => setSelected(index)} onClick={() => setSelected(index)}>
            <Glyph size={22} />{name}
          </button>
        ))}
      </div>
      <div>
        <h2>{groups[selected][1]}</h2>
        <Destinations ui={ui} items={items.filter(item => groupOf(item) === selected)} />
      </div>
    </div>
  );
}

function Navigation({ ui, List = Destinations }) {
  const { t } = ui;
  const drawer = useRef(null);
  const rail = useRef(null);
  const label = t('القائمة الرئيسية', 'Main navigation');
  useEffect(() => {
    rail.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [ui.active]);

  return (
    <>
      <aside className={s.rail} ref={rail}>
        {ui.variant === 'b' ? <div className={s.handle}><Menu size={21} /><span>{label}</span></div> : <Brand t={t} />}
        <nav aria-label={label}><List ui={ui} /></nav>
      </aside>
      <button type="button" className={s.menu} aria-label={t('فتح القائمة', 'Open menu')}
        onClick={() => drawer.current.showModal()}><Menu /></button>
      <dialog className={s.drawer} ref={drawer} aria-label={label}
        onClick={event => { if (event.target === drawer.current) drawer.current.close(); }}>
        <div>
          <div className={s.drawerHead}>
            <Brand t={t} />
            <button type="button" aria-label={t('إغلاق', 'Close')} onClick={() => drawer.current.close()}><X /></button>
          </div>
          <nav aria-label={label}><List ui={{ ...ui, navigate(id) { drawer.current.close(); ui.navigate(id); } }} /></nav>
        </div>
      </dialog>
    </>
  );
}

function Account({ ui }) {
  const { t, identity, role, logout, navigate, fail } = ui;
  const [pending, setPending] = useState(false);
  const name = identity.name || role;
  const panel = useRef(null);
  async function signOut() {
    setPending(true);
    if (await logout() === false) {
      setPending(false);
      panel.current?.hidePopover();
      fail(t('تعذّر تسجيل الخروج، أعد المحاولة.', 'Could not sign out. Try again.'));
    }
  }
  return (
    <>
      <button type="button" className={s.account} popoverTarget="staff-account" aria-label={t('قائمة الحساب', 'Account menu')}>
        <b>{profileInitials({ first_name: name, last_name: name.trim().split(/\s+/)[1] })}</b>
        <span>{name}<small>{ui.variant === 'c' ? identity.store || role : role}</small></span><ChevronDown size={16} />
      </button>
      <div id="staff-account" ref={panel} popover="auto" className={s.accountPanel}>
        <strong>{name}</strong><small>{role}</small>
        <button type="button" onClick={() => { panel.current.hidePopover(); navigate('profile'); }}>
          <UserRound size={18} />{t('الملف الشخصي', 'Profile')}
        </button>
        <button type="button" onClick={signOut} disabled={pending}>
          <LogOut size={18} />{t('تسجيل الخروج', 'Sign out')}
        </button>
      </div>
    </>
  );
}

function Preferences({ t }) {
  const { preferences, setPreference } = useAuthPreferences();
  const themes = {
    system: [Monitor, t('النظام', 'System')],
    light: [Sun, t('فاتح', 'Light')],
    dark: [Moon, t('داكن', 'Dark')],
  };
  const [Theme, current] = themes[preferences.theme];
  return (
    <>
      <button type="button" className={s.language} lang={t('en', 'ar')} aria-label={t('English', 'العربية')}
        onClick={() => setPreference('language', t('en', 'ar'))}>{t('EN', 'ع')}</button>
      <button type="button" popoverTarget="staff-theme" aria-label={t('المظهر', 'Appearance') + ', ' + current} title={current}>
        <Theme size={21} />
      </button>
      <div popover="auto" id="staff-theme" className={s.themePanel}>
        {Object.entries(themes).map(([key, [Icon, label]]) => (
          <button key={key} type="button" aria-pressed={preferences.theme === key} onClick={event => {
            event.currentTarget.parentElement.hidePopover();
            setPreference('theme', key);
          }}><Icon size={18} />{label}</button>
        ))}
      </div>
    </>
  );
}

function Alerts({ ui }) {
  const { feed, formatNumber, t } = ui;
  const count = feed.unreadCount;
  const panel = useRef(null);
  const label = t('الإشعارات', 'Notifications');
  if (ui.variant === 'c') {
    return (
      <button type="button" className={s.direct} data-direct="" aria-label={label + ' (' + formatNumber(count) + ')'}
        onClick={() => { void feed.refresh(); ui.navigate('notifications'); }}>
        <Bell size={20} /><span>{label}</span>{count > 0 ? <b dir="ltr">{formatNumber(count)}</b> : null}
      </button>
    );
  }
  return (
    <>
      <button type="button" className={s.bell} popoverTarget="staff-alerts"
        aria-label={label + ' (' + formatNumber(count) + ')'} onClick={() => {
          if (!panel.current.matches(':popover-open')) void feed.refresh();
        }}>
        <Bell size={21} />
        {count > 0 ? <b dir="ltr">{formatNumber(count)}</b> : null}
      </button>
      <div id="staff-alerts" ref={panel} popover="auto" className={s.alertPanel} aria-label={label}>
        <NotificationPreview ui={ui} close={() => panel.current.hidePopover()} />
      </div>
    </>
  );
}

function TimelineHeader({ ui }) {
  const { title, identity, role, t } = ui;
  return (
    <header className={s.header}>
      <Navigation ui={ui} />
      <div className={s.title}>
        <strong>{title}</strong>
        <small>{identity.store || (identity.role === 'admin' ? t('كل المتاجر', 'All stores') : role)}</small>
      </div>
      <div className={s.controls}>
        <Preferences t={t} /><Alerts ui={ui} /><Account ui={ui} />
      </div>
    </header>
  );
}

function InboxHeader({ ui }) {
  const { title, identity, role, t, items } = ui;
  return (
    <header className={s.mast}>
      <div className={s.header}>
        <Navigation ui={ui} List={Directory} />
        <Brand t={t} />
        <div className={s.title}>
          <strong>{identity.store || role}</strong>
          <small>{identity.role === 'admin' ? profileMemberSince(identity.registeredAt, t(false, true)) : role}</small>
        </div>
        <div className={s.controls}>
          <Preferences t={t} /><Alerts ui={ui} /><Account ui={ui} />
        </div>
      </div>
      <div className={s.shortcuts}>
        <strong>{title}</strong>
        <nav aria-label={t('وصول سريع', 'Quick access')}><Destinations ui={ui} items={items.slice(0, 3)} /></nav>
      </div>
    </header>
  );
}

function TopicsHeader({ ui }) {
  return (
    <header className={s.header}>
      <Navigation ui={ui} List={Sections} />
      <Account ui={ui} />
      <div className={s.title}>
        <strong>{ui.title}</strong>
        <small>{ui.identity.store || ui.role}</small>
      </div>
      <div className={s.controls}>
        <Alerts ui={ui} /><Preferences t={ui.t} />
      </div>
    </header>
  );
}

const headers = { a: TimelineHeader, b: InboxHeader, c: TopicsHeader };

export default function StaffPrototype({ children, contentClass, navigationKey, showToast, ...props }) {
  const { preferences } = useAuthPreferences();
  const t = (ar, en) => preferences.language === 'en' ? en : ar;
  const role = {
    admin: t('مدير المتاجر', 'Stores Manager'),
    'store-manager': t('مدير الفرع', 'Branch Manager'),
    'online-manager': t('مدير الأونلاين', 'Online Manager'),
  }[props.identity.role];
  const ui = { ...props, t, role, fail: message => showToast({ message, type: 'error' }) };
  const Header = headers[ui.variant];
  return (
    <div className={s.shell} data-variant={ui.variant}>
      <a className={s.skip} href="#main-content">{t('تخطّ إلى المحتوى', 'Skip to content')}</a>
      <Header key={navigationKey} ui={ui} />
      <main id="main-content" tabIndex={-1} className={contentClass + ' ' + s.content}>
        {ui.active === 'notifications' ? <NotificationPage ui={ui} /> : children}
      </main>
      <Switcher variant={ui.variant} t={t} />
    </div>
  );
}
