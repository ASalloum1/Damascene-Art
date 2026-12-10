// PROTOTYPE layout A (#230): a quiet list and a roomy reading pane. The list keeps
// one search row and light filter tabs; «محادثة دعم جديدة» opens in the reading
// pane, not in the list. The thread header puts its actions on the title's level.

import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import {
  ListBody, MessageList, ReplyBanner, ReplyComposer, StartFields, StartMessageAndPhoto, ThreadEmpty,
  claimPhrase, previewText,
} from './InboxParts.jsx';
import s from './LayoutA.module.css';

const FILTERS = [
  ['all', 'الكل', 'All'],
  ['open', 'مفتوحة', 'Open'],
  ['closed', 'مغلقة', 'Closed'],
];

export default function LayoutA({ inbox }) {
  const { english, list, start, active } = inbox;
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const composing = start.open;

  const selectConversation = (id) => {
    if (composing) start.cancel();
    inbox.select(id);
  };

  return (
    <div className={`im-layout ${s.layout}`} data-mobile-view={composing || inbox.selectedId ? 'thread' : 'list'}>
      <aside className={`im-sidebar ${s.sidebar}`} aria-label={english ? 'Customer support inbox' : 'صندوق دعم الزبائن'}>
        <div className={s.sidebarTop}>
          <div className={s.searchRow}>
            <input
              type="search"
              className="im-search-input"
              value={list.search}
              onChange={(e) => list.setSearch(e.target.value)}
              placeholder={english ? 'Search support threads...' : 'بحث في دعم الزبائن...'}
              aria-label={english ? 'Search support threads' : 'بحث في دعم الزبائن'}
            />
            <button
              type="button"
              className={`im-primary-btn ${s.newBtn}`}
              onClick={start.openForm}
              aria-pressed={composing}
              aria-label={english ? 'New support thread' : 'محادثة دعم جديدة'}
            >
              <Plus size={16} aria-hidden="true" />
              <span>{english ? 'New' : 'جديدة'}</span>
            </button>
          </div>
          <div className={s.filters} role="group" aria-label={english ? 'Filter support status' : 'تصفية حالة الدعم'}>
            {FILTERS.map(([key, ar, en]) => (
              <button
                key={key}
                type="button"
                className={s.filter}
                aria-pressed={list.statusFilter === key}
                onClick={() => list.setStatusFilter(key)}
              >
                {english ? en : ar}
                <span className={s.count}>{list.counts[key]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className={`im-conv-list ${s.list}`} role="list">
          <ListBody
            inbox={inbox}
            renderItem={(conv) => {
              const phrase = claimPhrase(conv, inbox);
              return (
                <button
                  type="button"
                  className={`im-conv-item ${s.row}`}
                  data-active={inbox.selectedId === conv.id && !composing ? 'true' : 'false'}
                  onClick={() => selectConversation(conv.id)}
                >
                  <span className={s.rowTop}>
                    <span className={s.name}>{conv.customer?.full_name || conv.customer?.email || `#${conv.id}`}</span>
                    <span className={s.time}>{inbox.formatTime(conv.last_message_at)}</span>
                  </span>
                  <span className={s.subject}>{conv.subject}</span>
                  <span className={s.rowBottom}>
                    <span className={s.preview}>{previewText(conv, english)}</span>
                    <span className={s.state} data-tone={phrase.tone}>{phrase.text}</span>
                    {conv.unread_count > 0 ? <span className="im-badge">{conv.unread_count}</span> : null}
                  </span>
                </button>
              );
            }}
          />
        </div>
      </aside>

      <div className={`im-thread-panel ${s.pane}`}>
        {composing ? (
          <form className={s.compose} onSubmit={start.submit} aria-labelledby="layout-a-compose-title">
            <div className={s.composeHeader}>
              <h2 id="layout-a-compose-title" className={s.composeTitle}>
                {english ? 'New support thread' : 'محادثة دعم جديدة'}
              </h2>
              <p className={s.composeHint}>
                {english
                  ? 'Starts a conversation with a registered customer, shown to them as Support Team.'
                  : 'تبدأ محادثة مع زبون مسجّل، وتظهر له باسم فريق الدعم.'}
              </p>
              <button type="button" className={s.close} onClick={start.cancel} aria-label={english ? 'Cancel' : 'إلغاء'} disabled={start.submitting}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className={s.composeBody}>
              <StartFields inbox={inbox} />
              <StartMessageAndPhoto inbox={inbox} />
            </div>
          </form>
        ) : !active ? (
          <ThreadEmpty english={english} />
        ) : (
          <>
            <ThreadHeader inbox={inbox} BackIcon={BackIcon} />
            <MessageList inbox={inbox} />
            {inbox.banner ? <ReplyBanner inbox={inbox} /> : <ReplyComposer inbox={inbox} />}
          </>
        )}
      </div>
    </div>
  );
}

function ThreadHeader({ inbox, BackIcon }) {
  const { english, active, claim, actions, busy } = inbox;
  return (
    <div className={s.header}>
      <div className={s.titleWrap}>
      <button type="button" className="im-secondary-btn im-back-btn" onClick={() => inbox.select(null)} aria-label={english ? 'Back to support list' : 'العودة إلى قائمة الدعم'}>
        <BackIcon size={16} aria-hidden="true" />
      </button>
      <div className={s.headerMain}>
        <h2 className={s.headerSubject}>{active.subject}</h2>
        <p className={s.headerCustomer}>
          {active.customer?.full_name}
          <span className={s.dot} aria-hidden="true">·</span>
          <span dir="ltr">{active.customer?.email}</span>
        </p>
        <div className="im-pill-row">
          <span className="im-pill" data-tone={claim.isClosed ? 'closed' : 'open'}>
            {claim.isClosed ? (english ? 'Closed' : 'مغلقة') : (english ? 'Open' : 'مفتوحة')}
          </span>
          <span className="im-pill" data-tone={active.claimed_by ? 'claimed' : 'unclaimed'}>{claim.label}</span>
          {active.linked_record ? <span className="im-pill" data-tone="link">{inbox.linkedLabel(active.linked_record)}</span> : null}
        </div>
      </div>
      </div>
      {actions.length > 0 ? (
        <div className={s.headerActions}>
          {actions.map((a) => (
            <button key={a.key} type="button" className={a.primary ? 'im-primary-btn' : 'im-secondary-btn'} disabled={busy} onClick={a.run}>
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
