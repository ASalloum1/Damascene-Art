import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Bell, Box, Check, ChevronDown, ChevronLeft, ChevronRight, Languages, LogOut, Menu, Monitor, Moon, Sun, UserRound, X } from 'lucide-react';
import { ChartNoAxesCombined, LayoutGrid, MessagesSquare, ShoppingBag } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { profileInitials, profileMemberSince } from '../staffProfile.mjs';
import { BASELINE, previewUrl, variants } from './routes.mjs';
import PageLink from './PageLink.jsx';
import { NotificationPage, NotificationPreview } from './Notifications.jsx';
import s from './StaffPrototype.module.css';

function Switcher({ variant, t, changeQuery, active }) {
  const index = variants.indexOf(variant);
  const names = {
    a: t('التسلسل الزمني', 'Timeline'),
    b: t('صندوق الوارد', 'Inbox'),
    c: t('حسب النوع', 'Topics'),
    k: t('التصميم الحالي', 'Current design'),
  };
  const choice = offset => variants[(index + offset + variants.length) % variants.length];
  // The baseline has no «كل الإشعارات» page, so K opens the dashboard home from there.
  const url = offset => previewUrl(
    choice(offset) === BASELINE && active === 'notifications' ? import.meta.env.BASE_URL : window.location.href,
    choice(offset),
  );
  // Moving to or from K swaps the whole layout, so it loads the page instead of changing the query.
  const inPlace = offset => changeQuery && variant !== BASELINE && choice(offset) !== BASELINE;
  const switchDesign = useEffectEvent(offset => {
    if (inPlace(offset)) changeQuery({ variant: choice(offset) });
    else window.location.assign(url(offset));
  });
  function follow(event, offset) {
    if (!inPlace(offset) || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    changeQuery({ variant: choice(offset) });
  }

  useEffect(() => {
    function cycle(event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || event.target.closest('input, textarea, select, [contenteditable], [role="tablist"], dialog, [popover]')
        || document.querySelector('dialog[open], :popover-open')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        switchDesign(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    window.addEventListener('keydown', cycle);
    return () => window.removeEventListener('keydown', cycle);
  }, []);

  return (
    <nav className={s.switcher} dir="ltr" aria-label={t('تبديل التصميم', 'Switch design')}>
      <a href={url(-1)} onClick={event => follow(event, -1)} aria-label={t('التصميم السابق', 'Previous design')}><ChevronLeft /></a>
      <b>{variant.toUpperCase()}</b><span dir="auto">{names[variant]}</span>
      <a href={url(1)} onClick={event => follow(event, 1)} aria-label={t('التصميم التالي', 'Next design')}><ChevronRight /></a>
    </nav>
  );
}

function Brand({ t }) {
  return <strong className={s.brand} translate="no"><Box size={26} aria-hidden="true" /><span>{t('الفن الدمشقي', 'Damascene Art')}</span></strong>;
}

function Destinations({ ui, items = ui.items }) {
  const { active, navigate, t, badges, formatNumber, MenuIcon } = ui;
  return items.map(({ id, slug, label, labelEn, icon: Glyph, badge, badgeHint, badgeHintEn }) => {
    const name = t(label, labelEn);
    const count = badges[badge || id];
    const hint = count > 0 ? [t(badgeHint, badgeHintEn), formatNumber(count)].filter(Boolean).join(' ') : '';
    return (
      <PageLink key={id} page={id} slug={slug} navigate={navigate} className={s.destination}
        aria-current={active === id ? 'page' : undefined} aria-label={hint ? name + ' (' + hint + ')' : name}>
        {MenuIcon ? <MenuIcon name={Glyph} size={21} className={ui.variant === 'a' ? s.railIcon : undefined} /> : <Glyph size={21} aria-hidden="true" />}
        <span>{name}</span>
        {count > 0 ? <b title={hint} dir="ltr">{formatNumber(count)}</b> : null}
      </PageLink>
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

function revealCurrent(container) {
  container.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
}

function Navigation({ ui, List = Destinations }) {
  const { t } = ui;
  const drawer = useRef(null);
  const rail = useRef(null);
  const label = t('القائمة الرئيسية', 'Main navigation');
  useEffect(() => {
    if (ui.variant === 'a') revealCurrent(rail.current);
  }, [ui.active, ui.variant]);

  return (
    <>
      <aside className={s.rail} ref={rail}
        onPointerEnter={event => revealCurrent(event.currentTarget)}
        onPointerLeave={event => {
          if (event.pointerType === 'mouse') rail.current.querySelector('input:focus')?.blur();
        }}>
        {ui.variant === 'b' ? <div className={s.handle}><Menu size={21} /><span>{label}</span></div> : <Brand t={t} />}
        <nav aria-label={label}><List ui={ui} /></nav>
      </aside>
      <button type="button" className={s.menu} aria-label={t('فتح القائمة', 'Open menu')}
        onClick={() => { drawer.current.showModal(); revealCurrent(drawer.current); }}><Menu /></button>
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
  const [submenu, setSubmenu] = useState(null);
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
      <div id="staff-account" ref={panel} popover="auto" className={s.accountPanel}
        onToggle={event => { if (event.newState === 'closed') setSubmenu(null); }}>
        <div className={ui.variant === 'a' ? s.mobileIdentity : undefined}>
          <strong>{name}</strong><small>{role}</small>
        </div>
        {identity.store ? <small dir="auto">{identity.store}</small> : null}
        <PageLink page="profile" navigate={id => { panel.current.hidePopover(); navigate(id); }}>
          <UserRound size={18} />{t('الملف الشخصي', 'Profile')}
        </PageLink>
        {ui.variant === 'a' ? (
          <div className={s.accountPreferences} onBlur={event => {
            // Keep the second row in place between touch focus and click.
            if (!event.currentTarget.contains(event.relatedTarget)) setSubmenu(null);
          }}>
            <PreferenceRow name="language" label={t('اللغة', 'Language')} options={{ ar: [Languages, 'العربية'], en: [Languages, 'English'] }}
              submenu={submenu} setSubmenu={setSubmenu} panel={panel} />
            <PreferenceRow name="theme" label={t('المظهر', 'Appearance')} options={themeOptions(t)}
              submenu={submenu} setSubmenu={setSubmenu} panel={panel} />
          </div>
        ) : null}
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

function Preferences({ t }) {
  const { preferences, setPreference } = useAuthPreferences();
  const themePanel = useRef(null);
  const themes = themeOptions(t);
  const [Theme, current] = themes[preferences.theme];
  const choices = Object.entries(themes).map(([key, [Icon, label]]) => (
    <button key={key} type="button" aria-pressed={preferences.theme === key} onClick={() => {
      themePanel.current.hidePopover();
      setPreference('theme', key);
    }}>
      <Icon size={18} />{label}
    </button>
  ));
  return (
    <>
      <button type="button" className={s.language} lang={t('en', 'ar')} aria-label={t('English', 'العربية')}
        onClick={() => setPreference('language', t('en', 'ar'))}>{t('EN', 'ع')}</button>
      <button type="button" popoverTarget="staff-theme" aria-label={t('المظهر', 'Appearance') + ', ' + current} title={current}>
        <Theme size={21} />
      </button>
      <div ref={themePanel} popover="auto" id="staff-theme" className={s.themePanel}>
        {choices}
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
      <PageLink page="notifications" className={s.direct} aria-label={label + ' (' + formatNumber(count) + ')'}
        navigate={id => { void feed.refresh(); ui.navigate(id); }}>
        <Bell size={20} /><span>{label}</span>{count > 0 ? <b dir="ltr">{formatNumber(count)}</b> : null}
      </PageLink>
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
  const { title, t } = ui;
  return (
    <header className={s.header}>
      <Navigation ui={ui} />
      <div className={s.title}>
        <strong>{ui.active === 'notifications' ? t('الفن الدمشقي', 'Damascene Art') : title}</strong>
      </div>
      <div className={s.controls}>
        <Alerts ui={ui} /><Account ui={ui} />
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

/** The switcher alone, over the current staff layout (?variant=k). */
export function BaselineSwitcher() {
  const { preferences } = useAuthPreferences();
  const t = (ar, en) => preferences.language === 'en' ? en : ar;
  return <Switcher variant={BASELINE} t={t} changeQuery={null} />;
}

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
      {ui.identity.role === 'admin' ? <a className={s.skip} href="#main-content">{t('تخطّ إلى المحتوى', 'Skip to content')}</a> : null}
      <Header key={navigationKey} ui={ui} />
      <main id="main-content" tabIndex={-1} className={contentClass + ' ' + s.content}>
        {ui.active === 'notifications' ? <NotificationPage ui={ui} /> : children}
      </main>
      <Switcher variant={ui.variant} t={t} changeQuery={ui.active ? ui.changeQuery : null} active={ui.active} />
    </div>
  );
}
