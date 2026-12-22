import { useMemo, useState } from 'react';
import { ArrowUpRight, Bell, BellOff, Check, CheckCheck, CircleAlert, MessageSquare, ShoppingBag, UserRound, Wallet } from 'lucide-react';
import hub from '../ProductsHubChrome.module.css';
import s from './StaffShell.module.css';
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

function useNotificationList(ui, query = {}) {
  const { t, feed, changeQuery } = ui;
  const unread = query.unread === '1';
  const setUnread = value => changeQuery({ unread: value ? '1' : null });
  const setCategory = value => changeQuery({ category: value === 'all' ? null : value });
  const types = categories(t);
  const category = Object.hasOwn(types, query.category) ? query.category : 'all';
  const typeOf = item => Object.hasOwn(types, item.type) ? item.type : 'other';
  const rows = feed.notifications.filter(item =>
    (!unread || !item.read) && (category === 'all' || typeOf(item) === category));
  const locale = t('ar-SY-u-nu-latn', 'en-GB');
  const { date, time } = useMemo(() => ({
    date: new Intl.DateTimeFormat(locale, { dateStyle: 'long' }),
    time: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }),
  }), [locale]);
  function open(item, close) {
    if (!item.read) void feed.markRead(item.id);
    if (item.link) {
      if (feed.select(item) === false) ui.fail(t('صفحة هذا الإشعار غير متاحة.', 'This notification’s page is unavailable.'));
      else close?.();
    }
  }
  return { ...ui, types, typeOf, rows, unread, setUnread, category, setCategory, date, time, open };
}

function ReadAll({ list }) {
  const { t, feed, fail } = list;
  const [pending, setPending] = useState(false);
  async function markAll() {
    setPending(true);
    try {
      if (await feed.markAllRead()) return;
    } catch (error) {
      console.error('ReadAll.markAll: failed to mark notifications as read', { status: error?.status });
    } finally {
      setPending(false);
    }
    fail(t('تعذّرت قراءة الكل، أعد المحاولة.', 'Could not mark all as read. Try again.'));
  }
  return (
    <button className={s.readAll} type="button" onClick={markAll} disabled={!feed.unreadCount || pending || feed.loading || Boolean(feed.error)}>
      <CheckCheck size={18} />{t('تحديد الكل كمقروء', 'Mark all as read')}
    </button>
  );
}

function Filters({ list }) {
  const { types, t, feed, formatNumber, category, setCategory, unread, setUnread } = list;
  return (
    <div className={s.filters}>
      <div className={hub.workbench + ' ' + s.readStatus} role="group" aria-label={t('حالة القراءة', 'Read status')}>
        <button type="button" aria-pressed={!unread} onClick={() => setUnread(false)}>{t('الكل', 'All')}</button>
        <button type="button" aria-pressed={unread} onClick={() => setUnread(true)}>
          {t('غير مقروءة', 'Unread')} <b><bdi dir="ltr">{formatNumber(feed.unreadCount)}</bdi></b>
        </button>
      </div>
      <select name="category" aria-label={t('نوع الإشعار', 'Notification type')} value={category} onChange={event => setCategory(event.target.value)}>
        <option value="all">{t('كل الأنواع', 'All types')}</option>
        {Object.entries(types).map(([type, [, label]]) => <option key={type} value={type}>{label}</option>)}
      </select>
    </div>
  );
}

function Results({ list, children }) {
  const { rows, feed, t } = list;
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

// The Arabic text names as many (NotificationService::NAMED_PRODUCTS).
const NAMED_PRODUCTS = 3;
const PRODUCT_REQUESTS = { addition: 'addition', modification: 'edit', restock: 'restock' };

/** A notification's English text; the server sends its Arabic text and the values inside it. */
function englishText({ translation, title, description }) {
  // Each value sits in a Unicode isolate, as in the Arabic text (ADR 0039).
  if (translation?.key === 'refused_parcel' && translation.order_number) {
    const code = `\u2066${translation.order_number}\u2069`;
    return {
      title: `Parcel refused at delivery ${code}`,
      description: `The customer refused order ${code} at delivery. The courier will bring it back to your branch. Receive and inspect it in “Courier parcels”.`,
    };
  }
  const request = translation?.key === 'product_request' && PRODUCT_REQUESTS[translation.type];
  if (request) {
    const names = translation.products.slice(0, NAMED_PRODUCTS).map(name => `\u2068${name}\u2069`).join(', ');
    const more = translation.products.length - NAMED_PRODUCTS;
    return {
      title: `New ${request} request`,
      description: `${request[0].toUpperCase()}${request.slice(1)} request from \u2068${translation.branch}\u2069${names && `: ${names}`}${more > 0 ? ` (+${more})` : ''}.`,
    };
  }
  return { title, description };
}

function Entry({ list, item, close }) {
  const { t, feed, types, typeOf, time, date, open } = list;
  const [Glyph, category] = types[typeOf(item)];
  const { title, description } = t(item, englishText(item));
  const stamp = new Date(item.timestamp);
  const canOpen = Boolean(item.link || !item.read);
  return (
    <li className={s.entry} data-unread={!item.read}>
      <Glyph size={20} aria-label={category} />
      <button className={s.message} type="button" disabled={!canOpen} onClick={() => open(item, close)}>
        <strong><bdi>{title || category}</bdi></strong>
        <span><bdi>{description}</bdi></span>
        <time dateTime={item.timestamp}>{close ? date.format(stamp) + ' · ' : ''}{time.format(stamp)}</time>
        {!item.read ? <span className="visually-hidden">{t('غير مقروء', 'Unread')}</span> : null}
      </button>
      {!item.read && !close ? (
        <button type="button" aria-label={t('تحديد كمقروء', 'Mark as read')} title={t('تحديد كمقروء', 'Mark as read')}
          onClick={() => feed.markRead(item.id)}><Check size={18} /></button>
      ) : null}
    </li>
  );
}

export function NotificationPreview({ ui, close }) {
  const list = useNotificationList(ui);
  const { t, rows } = list;
  return (
    <>
      <div className={s.headline}>
        <h2>{t('الإشعارات', 'Notifications')}</h2><ReadAll list={list} />
      </div>
      <div className={s.recent}>
        <Results list={list}>
          <ul>{rows.map(item => <Entry key={item.id} list={list} item={item} close={close} />)}</ul>
        </Results>
      </div>
      <PageLink className={s.seeAll} page="notifications" navigate={id => { close(); ui.navigate(id); }}>
        {t('جميع الإشعارات', 'All notifications')}<ArrowUpRight size={17} />
      </PageLink>
    </>
  );
}

export function NotificationPage({ ui }) {
  const list = useNotificationList(ui, ui.query);
  const { rows, date, title } = list;
  const days = groupBy(rows, item => date.format(new Date(item.timestamp)));
  return (
    <section className={s.timeline}>
      <div className={s.headline}><h1>{title}</h1><ReadAll list={list} /></div>
      <Filters list={list} />
      <Results list={list}>
        {days.map(([day, items]) => (
          <section key={day} className={s.day}>
            <h2>{day}</h2>
            <ul>{items.map(item => <Entry key={item.id} list={list} item={item} />)}</ul>
          </section>
        ))}
      </Results>
    </section>
  );
}
