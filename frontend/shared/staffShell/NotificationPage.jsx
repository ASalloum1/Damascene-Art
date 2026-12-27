// «الإشعارات» (#289, #404): the notifications by days, one row each. A press on a row opens the thing itself.

import { useRef } from 'react';
import { BellOff, Check, CheckCheck } from 'lucide-react';
import { focusWasLost } from '../focusWasLost.js';
import { isolateMoney } from '../inlineValue.jsx';
import LoadFailure from '../LoadFailure.jsx';
import { dayKey, dayText } from '../messages/messageText.mjs';
import { mergeRows } from '../notificationReads.mjs';
import { dateTimeText, timeText } from '../staffDateTime.mjs';
import { englishNotificationText } from '../staffNotificationText.mjs';
import Button from '../ui/Button.jsx';
import c from '../ui/controls.module.css';
import EmptyList from '../ui/EmptyList.jsx';
import PageActions from '../ui/PageActions.jsx';
import SelectField from '../ui/SelectField.jsx';
import { KINDS, kindOf } from './notificationKinds.js';
import PageHead from './PageHead.jsx';
import { openNotification, useReadAll } from './readNotifications.js';
import useNotificationPages from './useNotificationPages.js';
import s from './NotificationPage.module.css';

export default function NotificationPage({ ui }) {
  const { t, feed, title, query, changeQuery } = ui;
  const category = Object.hasOwn(KINDS, query.category) ? query.category : 'all';
  const onlyUnread = query.unread === '1';
  const kind = category === 'all' ? {} : { category };
  const pages = useNotificationPages(feed.load, [{ ...kind, ...(onlyUnread ? { read: 0 } : {}) }]);
  const clear = () => changeQuery({ unread: null, category: null });

  return (
    <div className={s.page}>
      <PageHead title={title} />
      <Filters ui={ui} category={category} onlyUnread={onlyUnread} />
      {pages.failed ? (
        <LoadFailure inPanel title={t('تعذّر تحميل الإشعارات', 'Could not load notifications')} onRetry={pages.retry} retrying={pages.busy} />
      ) : pages.lists ? (
        <Lists ui={ui} pages={pages} category={category} onlyUnread={onlyUnread} onClear={clear} />
      ) : (
        <div className={s.card} role="status" aria-label={t('جارٍ تحميل الإشعارات…', 'Loading notifications…')}>
          {Array.from({ length: 8 }, (_, index) => <i key={index} className={s.skeleton} />)}
        </div>
      )}
    </div>
  );
}

function Filters({ ui, category, onlyUnread }) {
  const { t, feed, formatNumber, changeQuery } = ui;
  const readAll = useReadAll(ui);
  return (
    <div className={s.filters}>
      <div className={c.segments} role="group" aria-label={t('حالة القراءة', 'Read status')}>
        <button type="button" className={c.segment} aria-pressed={!onlyUnread} onClick={() => changeQuery({ unread: null })}>{t('الكل', 'All')}</button>
        <button type="button" className={c.segment} aria-pressed={onlyUnread} onClick={() => changeQuery({ unread: '1' })}>
          {t('غير مقروءة', 'Unread')} <b><bdi dir="ltr">{formatNumber(feed.unreadCount)}</bdi></b>
        </button>
      </div>
      <div className={s.kinds}>
        <SelectField name="category" ariaLabel={t('نوع الإشعار', 'Notification type')} value={category}
          onChange={(event) => changeQuery({ category: event.target.value === 'all' ? null : event.target.value })}
          options={[{ value: 'all', label: t('كل الأنواع', 'All types') }, ...Object.entries(KINDS).map(([value, [, ar, en]]) => ({ value, label: t(ar, en) }))]} />
      </div>
      <PageActions><Button variant="outline" icon={CheckCheck} {...readAll}>{t('تحديد الكل كمقروء', 'Mark all as read')}</Button></PageActions>
    </div>
  );
}

function Lists({ ui, pages, category, onlyUnread, onClear }) {
  const { t, feed } = ui;
  const [list] = pages.lists;
  // What arrives while the page stands open is in the bell's list first.
  const news = feed.notifications.filter((row) => !row.read && (category === 'all' || kindOf(row) === category));
  const rows = mergeRows(news, list.rows).filter((row) => !onlyUnread || !feed.isRead(row));
  if (!rows.length) {
    return (
      <EmptyList icon={BellOff} english={t(false, true)} filtered={onlyUnread || category !== 'all'} onClear={onClear}
        noMatch={t('لا توجد إشعارات تطابق التصفية.', 'No notifications match these filters.')}
        none={t('لا توجد إشعارات بعد. ستظهر التحديثات هنا.', 'No notifications yet. Updates will appear here.')} />
    );
  }
  return (
    <div className={s.lists} aria-busy={pages.busy || undefined}>
      <Days ui={ui} rows={rows} />
      <More ui={ui} pages={pages} index={0} />
    </div>
  );
}

function Days({ ui, rows }) {
  const english = ui.t(false, true);
  const days = [];
  for (const row of rows) {
    const key = dayKey(row.timestamp);
    if (days.at(-1)?.key !== key) days.push({ key, title: dayText(row.timestamp, english), rows: [] });
    days.at(-1).rows.push(row);
  }
  return days.map((day) => <Group key={day.key} ui={ui} title={day.title} rows={day.rows} timeOf={(row) => timeText(row.timestamp, english)} />);
}

function Group({ ui, title, rows, timeOf }) {
  return (
    <section className={s.group}>
      <h2>{title}</h2>
      <ul className={s.card}>
        {rows.map((row) => <Row key={row.id} ui={ui} row={row} time={timeOf(row)} />)}
      </ul>
    </section>
  );
}

function Row({ ui, row, time }) {
  const { t, feed } = ui;
  const [Glyph, ...names] = KINDS[kindOf(row)];
  const { title, description } = t(row, englishNotificationText(row));
  const unread = !feed.isRead(row);
  const line = useRef(null);

  async function markRead() {
    const next = line.current.nextElementSibling ?? line.current.previousElementSibling;
    await feed.markRead(row.id);
    // The pressed button goes, and with «غير مقروءة» its row too.
    requestAnimationFrame(() => {
      if (focusWasLost()) (line.current ?? next)?.querySelector('button:enabled')?.focus();
    });
  }

  return (
    <li ref={line} className={s.row} data-unread={unread || undefined} data-notification={row.id}>
      <Glyph size={18} strokeWidth={1.75} role="img" aria-label={t(...names)} />
      <button type="button" className={s.open} disabled={!row.link && !unread} onClick={() => openNotification(ui, row)}>
        <strong><bdi>{isolateMoney(title || t(...names))}</bdi></strong>
        <span><bdi>{isolateMoney(description)}</bdi></span>
        {unread ? <span className="visually-hidden">{t('غير مقروء', 'Unread')}</span> : null}
      </button>
      <time dateTime={row.timestamp} title={dateTimeText(row.timestamp, t(false, true))}>{time}</time>
      {unread ? (
        <button type="button" className={`${c.icon} ${s.check}`} aria-label={t('تحديد كمقروء', 'Mark as read')} title={t('تحديد كمقروء', 'Mark as read')} onClick={markRead}>
          <Check size={18} aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}

/** The rest of a list, a page at a time. */
function More({ ui, pages, index }) {
  const { t, formatNumber } = ui;
  const { rows, page } = pages.lists[index];
  if (!page.next_cursor) return null;
  const left = page.total - rows.length;

  async function show() {
    const last = rows.at(-1).id;
    await pages.more(index);
    // With the last page the button goes: on to the first row that it brought.
    requestAnimationFrame(() => {
      if (!focusWasLost()) return;
      const shown = [...document.querySelectorAll('[data-notification]')];
      shown[shown.findIndex((row) => row.dataset.notification === String(last)) + 1]?.querySelector('button:enabled')?.focus();
    });
  }

  return (
    <div className={s.more}>
      {pages.stuck === index ? <p role="alert">{t('تعذّر تحميل المزيد. أعد المحاولة.', 'Could not load more. Try again.')}</p> : null}
      <Button variant="outline" loading={pages.turning === index} onClick={show}>
        {t(`عرض المزيد (بقي ${formatNumber(left)})`, `Show more (${formatNumber(left)} left)`)}
      </Button>
    </div>
  );
}
