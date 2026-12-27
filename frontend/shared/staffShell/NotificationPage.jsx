// «الإشعارات» (#289, #404): what nobody has read yet, then the others by days, one row each. A press on a row opens the
// thing itself. A row that is read here keeps its place until the page is opened again: the next one must not slide
// under a second press.

import { useRef } from 'react';
import { BellOff, Check, CheckCheck } from 'lucide-react';
import { focusWasLost } from '../focusWasLost.js';
import { ageOf } from '../home/homeModel.mjs';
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
import ShowMore from '../ui/ShowMore.jsx';
import useRowPages from '../useRowPages.js';
import { KINDS, kindOf } from './notificationKinds.js';
import PageHead from './PageHead.jsx';
import { openNotification, useReadAll } from './readNotifications.js';
import s from './NotificationPage.module.css';

export default function NotificationPage({ ui }) {
  const { t, feed, title, query, changeQuery } = ui;
  const category = Object.hasOwn(KINDS, query.category) ? query.category : 'all';
  const onlyUnread = query.unread === '1';
  const kind = category === 'all' ? {} : { category };
  // After «تحديد الكل كمقروء» nothing waits any more, on the pages that are not here either.
  const pages = useRowPages(feed.load, [{ ...kind, read: 0 }, ...(onlyUnread ? [] : [{ ...kind, read: 1 }])], feed.allReadAt);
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
  const { t, feed, formatNumber } = ui;
  const [waiting, seen] = pages.lists;
  // What arrives while the page stands open is in the bell's list first.
  const read = new Map(seen?.rows.map((row) => [row.id, row.timestamp]));
  const news = feed.notifications.filter((row) => !row.read && read.get(row.id) !== row.timestamp && (category === 'all' || kindOf(row) === category));
  const first = mergeRows(news, waiting.rows).filter((row) => !onlyUnread || !feed.isRead(row));
  const rest = (seen?.rows ?? []).filter((row) => !first.some(({ id }) => id === row.id));
  if (!first.length && !rest.length && !waiting.page.next_cursor) {
    return (
      <EmptyList icon={BellOff} english={t(false, true)} filtered={onlyUnread || category !== 'all'} onClear={onClear}
        noMatch={t('لا توجد إشعارات تطابق التصفية.', 'No notifications match these filters.')}
        none={t('لا توجد إشعارات بعد. ستظهر التحديثات هنا.', 'No notifications yet. Updates will appear here.')} />
    );
  }
  const left = first.filter((row) => !feed.isRead(row)).length + waiting.page.remaining;
  return (
    <div className={s.lists} aria-busy={pages.busy || undefined}>
      {first.length ? <Group ui={ui} title={left ? <>{t('غير مقروءة', 'Unread')} <b>{formatNumber(left)}</b></> : t('قرأتها الآن', 'Just read')} rows={first} timeOf={(row) => ageOf(row.timestamp, new Date(), t('ar', 'en'))?.text} /> : null}
      <ShowMore pages={pages} english={t(false, true)} />
      <Days ui={ui} rows={rest} />
      {seen ? <ShowMore pages={pages} index={1} english={t(false, true)} /> : null}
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
    // The pressed button goes, and with «غير مقروءة» its row too. A row that leads nowhere has nothing left to press.
    requestAnimationFrame(() => {
      if (focusWasLost()) [line.current, next].map((row) => row?.querySelector('button:enabled')).find(Boolean)?.focus();
    });
  }

  return (
    <li ref={line} className={s.row} data-unread={unread || undefined} data-row={row.id}>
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
