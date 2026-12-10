// PROTOTYPE layout C (#230): the thread header shows only the subject; the customer,
// state, claim and every action live in a details column beside the messages (a
// strip above them when the pane is narrow). «محادثة دعم جديدة» replaces the list
// column while it is open, so nothing stacks under the search.

import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import {
  ListBody, MessageList, ReplyBanner, ReplyComposer, StartFields, StartMessageAndPhoto, ThreadEmpty,
  claimPhrase, initials, previewText,
} from './InboxParts.jsx';
import s from './LayoutC.module.css';

export default function LayoutC({ inbox }) {
  const { english, list, start, active } = inbox;
  const BackIcon = english ? ArrowLeft : ArrowRight;

  return (
    <div className={`im-layout ${s.layout}`} data-mobile-view={inbox.selectedId && !start.open ? 'thread' : 'list'}>
      <aside className={`im-sidebar ${s.sidebar}`} aria-label={english ? 'Customer support inbox' : 'صندوق دعم الزبائن'}>
        {start.open ? (
          <form className={s.startForm} onSubmit={start.submit} aria-labelledby="layout-c-start-title">
            <div className={s.startHeader}>
              <h2 id="layout-c-start-title" className={s.startTitle}>{english ? 'New support thread' : 'محادثة دعم جديدة'}</h2>
              <button type="button" className={s.close} onClick={start.cancel} aria-label={english ? 'Cancel' : 'إلغاء'} disabled={start.submitting}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className={s.startBody}>
              <StartFields inbox={inbox} />
              <StartMessageAndPhoto inbox={inbox} />
            </div>
          </form>
        ) : (
          <>
            <div className={s.sidebarTop}>
              <input
                type="search"
                className="im-search-input"
                value={list.search}
                onChange={(e) => list.setSearch(e.target.value)}
                placeholder={english ? 'Search support threads...' : 'بحث في دعم الزبائن...'}
                aria-label={english ? 'Search support threads' : 'بحث في دعم الزبائن'}
              />
              <select
                className={`im-select ${s.statusSelect}`}
                value={list.statusFilter}
                onChange={(e) => list.setStatusFilter(e.target.value)}
                aria-label={english ? 'Filter support status' : 'تصفية حالة الدعم'}
              >
                <option value="all">{english ? `All (${list.counts.all})` : `الكل (${list.counts.all})`}</option>
                <option value="open">{english ? `Open (${list.counts.open})` : `مفتوحة (${list.counts.open})`}</option>
                <option value="closed">{english ? `Closed (${list.counts.closed})` : `مغلقة (${list.counts.closed})`}</option>
              </select>
            </div>

            <div className={`im-conv-list ${s.list}`} role="list">
              <ListBody
                inbox={inbox}
                renderItem={(conv) => {
                  const phrase = claimPhrase(conv, inbox);
                  const name = conv.customer?.full_name || conv.customer?.email || `#${conv.id}`;
                  return (
                    <button
                      type="button"
                      className={`im-conv-item ${s.row}`}
                      data-active={inbox.selectedId === conv.id ? 'true' : 'false'}
                      onClick={() => inbox.select(conv.id)}
                    >
                      <span className={s.avatar} data-tone={phrase.tone} aria-hidden="true">{initials(name)}</span>
                      <span className={s.rowText}>
                        <span className={s.rowTop}>
                          <span className={s.name}>{name}</span>
                          <span className={s.time}>{inbox.formatTime(conv.last_message_at)}</span>
                        </span>
                        <span className={s.subject}>{conv.subject}</span>
                        <span className={s.rowBottom}>
                          <span className={s.preview}>{previewText(conv, english)}</span>
                          {conv.unread_count > 0 ? <span className="im-badge">{conv.unread_count}</span> : null}
                        </span>
                      </span>
                    </button>
                  );
                }}
              />
            </div>

            <div className={s.sidebarFoot}>
              <button type="button" className={`im-primary-btn ${s.newBtn}`} onClick={start.openForm}>
                <Plus size={16} aria-hidden="true" />
                <span>{english ? 'New support thread' : 'محادثة دعم جديدة'}</span>
              </button>
            </div>
          </>
        )}
      </aside>

      <div className={`im-thread-panel ${s.pane}`}>
        {!active ? (
          <ThreadEmpty english={english} />
        ) : (
          <div className={s.grid}>
            <div className={s.header}>
              <button type="button" className="im-secondary-btn im-back-btn" onClick={() => inbox.select(null)} aria-label={english ? 'Back to support list' : 'العودة إلى قائمة الدعم'}>
                <BackIcon size={16} aria-hidden="true" />
              </button>
              <h2 className={s.headerSubject}>{active.subject}</h2>
            </div>
            <DetailsRail inbox={inbox} />
            <div className={s.messagesArea}>
              <MessageList inbox={inbox} />
            </div>
            <div className={s.replyArea}>
              {inbox.banner ? <ReplyBanner inbox={inbox} /> : <ReplyComposer inbox={inbox} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DetailsRail({ inbox }) {
  const { english, active, claim, actions, busy } = inbox;
  return (
    <aside className={s.rail} aria-label={english ? 'Conversation details' : 'تفاصيل المحادثة'}>
      <dl className={s.facts}>
        <div className={s.fact}>
          <dt>{english ? 'Customer' : 'الزبون'}</dt>
          <dd>
            <span className={s.factStrong}>{active.customer?.full_name}</span>
            <span className={s.factMuted} dir="ltr">{active.customer?.email}</span>
          </dd>
        </div>
        <div className={s.fact}>
          <dt>{english ? 'Status' : 'الحالة'}</dt>
          <dd>
            <span className="im-pill" data-tone={claim.isClosed ? 'closed' : 'open'}>
              {claim.isClosed ? (english ? 'Closed' : 'مغلقة') : (english ? 'Open' : 'مفتوحة')}
            </span>
          </dd>
        </div>
        <div className={s.fact}>
          <dt>{english ? 'Claimed' : 'الاستلام'}</dt>
          <dd>
            <span className="im-pill" data-tone={active.claimed_by ? 'claimed' : 'unclaimed'}>{claim.label}</span>
          </dd>
        </div>
        {active.linked_record ? (
          <div className={s.fact}>
            <dt>{english ? 'Linked to' : 'مرتبطة بـ'}</dt>
            <dd><span className="im-pill" data-tone="link">{inbox.linkedLabel(active.linked_record)}</span></dd>
          </div>
        ) : null}
      </dl>
      {actions.length > 0 ? (
        <div className={s.railActions}>
          {actions.map((a) => (
            <button key={a.key} type="button" className={a.primary ? 'im-primary-btn' : 'im-secondary-btn'} disabled={busy} onClick={a.run}>
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
    </aside>
  );
}
