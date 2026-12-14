import { useState } from 'react';
import { ArrowUpRight, Bell, BellOff, Check, CheckCheck, ChevronDown, CircleAlert, MessageSquare, ShoppingBag, UserRound, Wallet, X } from 'lucide-react';
import hub from '../ProductsHubChrome.module.css';
import s from './StaffPrototype.module.css';
import PageLink from './PageLink.jsx';

function categories(t) {
  return {
    order: [ShoppingBag, t('الطلبات', 'Orders')],
    alert: [CircleAlert, t('التنبيهات', 'Alerts')],
    message: [MessageSquare, t('الرسائل', 'Messages')],
    financial: [Wallet, t('المالية', 'Finance')],
    user: [UserRound, t('المستخدمون', 'Users')],
    other: [Bell, t('أخرى', 'Other')],
  };
}

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(row);
  }
  return [...groups];
}

function useInbox(ui, pageQuery) {
  const { t, feed } = ui;
  const [panelQuery, setPanelQuery] = useState({});
  const query = pageQuery ?? panelQuery;
  const update = pageQuery ? ui.changeQuery : changes => setPanelQuery({ ...panelQuery, ...changes });
  const unread = query.unread === '1';
  const setUnread = value => update({ unread: value ? '1' : null, selected: null });
  const setCategory = value => update({ category: value === 'all' ? null : value, selected: null });
  const types = categories(t);
  const category = ui.variant !== 'c' && Object.hasOwn(types, query.category) ? query.category : 'all';
  const typeOf = item => Object.hasOwn(types, item.type) ? item.type : 'other';
  const rows = feed.notifications.filter(item =>
    (!unread || !item.read) && (category === 'all' || typeOf(item) === category));
  const locale = t('ar-SY-u-nu-latn', 'en-GB');
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
  function open(item, close) {
    if (!item.read) void feed.markRead(item.id);
    if (item.link) {
      if (feed.select(item) === false) ui.fail(t('صفحة هذا الإشعار غير متاحة.', 'This notification’s page is unavailable.'));
      else close?.();
    }
  }
  return { ...ui, types, typeOf, rows, unread, setUnread, category, setCategory, date, time, open };
}

function ReadAll({ inbox }) {
  const { t, feed, fail } = inbox;
  const [pending, setPending] = useState(false);
  async function markAll() {
    setPending(true);
    if (!await feed.markAllRead()) fail(t('تعذّرت قراءة الكل، أعد المحاولة.', 'Could not mark all as read. Try again.'));
    setPending(false);
  }
  return (
    <button className={s.readAll} type="button" onClick={markAll} disabled={!feed.unreadCount || pending || feed.loading || Boolean(feed.error)}>
      <CheckCheck size={18} />{t('تحديد الكل كمقروء', 'Mark all as read')}
    </button>
  );
}

function Filters({ inbox }) {
  const { types, t, feed, formatNumber, category, setCategory, unread, setUnread } = inbox;
  const status = (
    <>
      <button type="button" aria-pressed={!unread} onClick={() => setUnread(false)}>{t('الكل', 'All')}</button>
      <button type="button" aria-pressed={unread} onClick={() => setUnread(true)}>
        {t('غير مقروءة', 'Unread')} <b>{formatNumber(feed.unreadCount)}</b>
      </button>
    </>
  );
  return (
    <div className={s.filters}>
      {inbox.variant === 'a' ? (
        <div className={hub.workbench + ' ' + s.readStatus} role="group" aria-label={t('حالة القراءة', 'Read status')}>
          {status}
        </div>
      ) : status}
      <select name="category" aria-label={t('نوع الإشعار', 'Notification type')} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="all">{t('كل الأنواع', 'All types')}</option>
        {Object.entries(types).map(([type, [, label]]) => <option key={type} value={type}>{label}</option>)}
      </select>
    </div>
  );
}

function Results({ inbox, children }) {
  const { rows, feed, t } = inbox;
  if (feed.error) return (
    <div role="alert" className={s.empty}>
      {feed.error}<button type="button" onClick={() => feed.refresh()}>{t('إعادة المحاولة', 'Try again')}</button>
    </div>
  );
  if (feed.loading && !feed.notifications.length) return (
    <p className={s.empty} role="status">{t('جارٍ تحميل الإشعارات…', 'Loading notifications…')}</p>
  );
  if (!rows.length) return (
    <div className={s.empty} role="status">
      <BellOff size={28} aria-hidden="true" />
      {feed.notifications.length ? t('لا توجد إشعارات تطابق التصفية.', 'No notifications match these filters.')
        : t('لا توجد إشعارات بعد. ستظهر التحديثات هنا.', 'No notifications yet. Updates will appear here.')}
    </div>
  );
  return children;
}

function Entry({ inbox, item, close }) {
  const { t, feed, types, typeOf, time, date, open } = inbox;
  const [Glyph, category] = types[typeOf(item)];
  const stamp = new Date(item.timestamp);
  const canOpen = Boolean(item.link || !item.read);
  return (
    <li className={s.entry} data-unread={!item.read}>
      <Glyph size={20} aria-label={category} />
      <button className={s.message} type="button" disabled={!canOpen} onClick={() => open(item, close)}>
        <strong dir="auto">{item.title || category}</strong>
        <span dir="auto">{item.description}</span>
        <time dateTime={item.timestamp}>{close || inbox.variant === 'c' ? date.format(stamp) + ' · ' : ''}{time.format(stamp)}</time>
        {!item.read ? <span className="visually-hidden">{t('غير مقروء', 'Unread')}</span> : null}
        {/* A drops the arrow, on the page and in the bell dropdown: the whole entry opens its page. */}
        {item.link && inbox.variant !== 'a' ? <ArrowUpRight size={16} aria-hidden="true" /> : null}
      </button>
      {!item.read && item.link && !(close && inbox.variant === 'a') ? (
        <button type="button" aria-label={t('تحديد كمقروء', 'Mark as read')} title={t('تحديد كمقروء', 'Mark as read')}
          onClick={() => feed.markRead(item.id)}><Check size={18} /></button>
      ) : null}
    </li>
  );
}

export function NotificationPreview({ ui, close }) {
  const inbox = useInbox(ui);
  const { t, rows } = inbox;
  return (
    <>
      <div className={s.headline}>
        <h2>{t('الإشعارات', 'Notifications')}</h2><ReadAll inbox={inbox} />
        {ui.variant === 'b' ? <button type="button" onClick={close} aria-label={t('إغلاق', 'Close')}><X /></button> : null}
      </div>
      {ui.variant === 'b' ? <Filters inbox={inbox} /> : null}
      <div className={s.recent}>
        <Results inbox={inbox}>
          <ul>{rows.map(item => <Entry key={item.id} inbox={inbox} item={item} close={close} />)}</ul>
        </Results>
      </div>
      <PageLink className={s.seeAll} page="notifications" navigate={id => { close(); ui.navigate(id); }}>
        {t('جميع الإشعارات', 'All notifications')}<ArrowUpRight size={17} />
      </PageLink>
    </>
  );
}

function Timeline({ inbox }) {
  const { rows, date, title } = inbox;
  const days = groupBy(rows, item => date.format(new Date(item.timestamp)));
  return (
    <section className={s.timeline}>
      <div className={s.headline}><h1>{title}</h1><ReadAll inbox={inbox} /></div>
      <Filters inbox={inbox} />
      <Results inbox={inbox}>
        {days.map(([day, items]) => (
          <section key={day} className={s.day}>
            <h2>{day}</h2>
            <ul>{items.map(item => <Entry key={item.id} inbox={inbox} item={item} />)}</ul>
          </section>
        ))}
      </Results>
    </section>
  );
}

function Inbox({ inbox }) {
  const { t, rows, typeOf, types, date, time, feed, open, title } = inbox;
  const current = rows.find(row => String(row.id) === inbox.query.selected) || rows[0];
  return (
    <section className={s.inbox}>
      <div className={s.headline}><h1>{title}</h1><ReadAll inbox={inbox} /></div>
      <Filters inbox={inbox} />
      <Results inbox={inbox}>
        <div className={s.split}>
          <ul>
            {rows.map(item => (
              <li key={item.id}>
                <button type="button" aria-pressed={item === current} onClick={() => inbox.changeQuery({ selected: String(item.id) })}>
                  <span>{types[typeOf(item)][1]}{item.read ? null : <b>{t('غير مقروء', 'Unread')}</b>}</span>
                  <strong dir="auto">{item.title}</strong>
                  <time dateTime={item.timestamp}>{date.format(new Date(item.timestamp))}</time>
                </button>
              </li>
            ))}
          </ul>
          {current ? (
            <article aria-live="polite">
              <h2 dir="auto">{current.title}</h2>
              <time dateTime={current.timestamp}>{date.format(new Date(current.timestamp))} · {time.format(new Date(current.timestamp))}</time>
              <p dir="auto">{current.description}</p>
              <div>
                {current.link ? (
                  <button type="button" onClick={() => open(current)}><ArrowUpRight size={18} />{t('فتح السجل', 'Open record')}</button>
                ) : null}
                {!current.read ? (
                  <button type="button" onClick={() => feed.markRead(current.id)}><Check size={18} />{t('تحديد كمقروء', 'Mark as read')}</button>
                ) : null}
              </div>
            </article>
          ) : null}
        </div>
      </Results>
    </section>
  );
}

function Topics({ inbox }) {
  const { t, rows, typeOf, types, formatNumber, title, unread, setUnread, feed } = inbox;
  return (
    <section className={s.topics}>
      <div className={s.topicActions}>
        <h1>{title}</h1>
        <label>
          <input type="checkbox" name="unread" checked={unread} onChange={event => setUnread(event.target.checked)} />
          {t('غير المقروءة فقط', 'Unread only')} ({formatNumber(feed.unreadCount)})
        </label>
        <ReadAll inbox={inbox} />
      </div>
      <div>
        <Results inbox={inbox}>
          {groupBy(rows, typeOf).map(([type, items]) => {
            const [Glyph, name] = types[type];
            return (
              <details key={type} open className={s.topic}>
                <summary><Glyph size={22} />{name}<b>{formatNumber(items.length)}</b><ChevronDown size={20} /></summary>
                <ul>{items.map(item => <Entry key={item.id} inbox={inbox} item={item} />)}</ul>
              </details>
            );
          })}
        </Results>
      </div>
    </section>
  );
}

export function NotificationPage({ ui }) {
  const inbox = useInbox(ui, ui.query);
  if (ui.variant === 'b') return <Inbox inbox={inbox} />;
  if (ui.variant === 'c') return <Topics inbox={inbox} />;
  return <Timeline inbox={inbox} />;
}
