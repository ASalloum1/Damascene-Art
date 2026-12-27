// The bell's list (#275): the newest few with their whole text, and the way to all of them.

import { ArrowUpLeft, ArrowUpRight, BellOff, CheckCheck } from 'lucide-react';
import { isolateMoney } from '../inlineValue.jsx';
import LoadFailure from '../LoadFailure.jsx';
import { dateTimeText } from '../staffDateTime.mjs';
import { englishNotificationText } from '../staffNotificationText.mjs';
import { KINDS, kindOf } from './notificationKinds.js';
import PageLink from './PageLink.jsx';
import { openNotification, useReadAll } from './readNotifications.js';
import s from './StaffShell.module.css';

export function NotificationPreview({ ui, close }) {
  const { t } = ui;
  const readAll = useReadAll(ui);
  return (
    <>
      <div className={s.headline}>
        <h2>{t('الإشعارات', 'Notifications')}</h2>
        <button type="button" className={s.readAll} {...readAll}><CheckCheck size={18} />{t('تحديد الكل كمقروء', 'Mark all as read')}</button>
      </div>
      <div className={s.recent}><Newest ui={ui} close={close} /></div>
      <PageLink className={s.seeAll} page="notifications" navigate={(id) => { close(); ui.navigate(id); }}>
        {t('جميع الإشعارات', 'All notifications')}{t(<ArrowUpLeft size={17} />, <ArrowUpRight size={17} />)}
      </PageLink>
    </>
  );
}

function Newest({ ui, close }) {
  const { t, feed } = ui;
  if (feed.error) return <LoadFailure inPanel compact title={feed.error} onRetry={() => feed.refresh()} />;
  if (feed.notifications.length) return <ul>{feed.notifications.map((row) => <Entry key={row.id} ui={ui} row={row} close={close} />)}</ul>;
  if (feed.loading) return <p className={s.empty} role="status">{t('جارٍ تحميل الإشعارات…', 'Loading notifications…')}</p>;
  return (
    <div className={s.empty} role="status">
      <BellOff size={28} aria-hidden="true" />
      {t('لا توجد إشعارات بعد. ستظهر التحديثات هنا.', 'No notifications yet. Updates will appear here.')}
    </div>
  );
}

function Entry({ ui, row, close }) {
  const { t, feed } = ui;
  const [Glyph, ...names] = KINDS[kindOf(row)];
  const { title, description } = t(row, englishNotificationText(row));
  const unread = !feed.isRead(row);
  return (
    <li className={s.entry} data-unread={unread}>
      <Glyph size={20} role="img" aria-label={t(...names)} />
      <button className={s.message} type="button" disabled={!row.link && !unread} onClick={() => openNotification(ui, row, close)}>
        <strong><bdi>{isolateMoney(title || t(...names))}</bdi></strong>
        <span><bdi>{isolateMoney(description)}</bdi></span>
        <time dateTime={row.timestamp}>{dateTimeText(row.timestamp, t(false, true))}</time>
        {unread ? <span className="visually-hidden">{t('غير مقروء', 'Unread')}</span> : null}
      </button>
    </li>
  );
}
