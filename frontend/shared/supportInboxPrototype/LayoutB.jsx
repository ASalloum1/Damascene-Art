// PROTOTYPE layout B (#230): the list is grouped by what needs doing (waiting to be
// claimed, claimed by you, with a colleague, closed), so no status chips or filter
// tabs. Claiming sits right above the reply box, where it matters; the header keeps
// only close. «محادثة دعم جديدة» opens in a dialog (native <dialog>).

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, Plus, X } from 'lucide-react';
import {
  ListBody, MessageList, ReplyBanner, ReplyComposer, StartFields, StartMessageAndPhoto, ThreadEmpty,
  previewText,
} from './InboxParts.jsx';
import s from './LayoutB.module.css';

function groupsFor(items, inbox) {
  const me = Number(inbox.currentUserId);
  const open = items.filter((c) => c.status !== 'closed');
  return [
    { key: 'unclaimed', title: ['تنتظر الاستلام', 'Waiting to be claimed'], items: open.filter((c) => !c.claimed_by) },
    { key: 'mine', title: ['مستلمة منك', 'Claimed by you'], items: open.filter((c) => c.claimed_by && Number(c.claimed_by.id) === me) },
    { key: 'others', title: ['مع زميل', 'With a colleague'], items: open.filter((c) => c.claimed_by && Number(c.claimed_by.id) !== me) },
    { key: 'closed', title: ['مغلقة', 'Closed'], items: items.filter((c) => c.status === 'closed'), collapsible: true },
  ];
}

export default function LayoutB({ inbox }) {
  const { english, list, start, active } = inbox;
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const [closedOpen, setClosedOpen] = useState(false);
  const groups = groupsFor(list.items, inbox);

  return (
    <div className={`im-layout ${s.layout}`} data-mobile-view={inbox.selectedId ? 'thread' : 'list'}>
      <aside className={`im-sidebar ${s.sidebar}`} aria-label={english ? 'Customer support inbox' : 'صندوق دعم الزبائن'}>
        <div className={s.sidebarTop}>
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
            className={s.newBtn}
            onClick={start.openForm}
            aria-label={english ? 'New support thread' : 'محادثة دعم جديدة'}
            title={english ? 'New support thread' : 'محادثة دعم جديدة'}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={`im-conv-list ${s.list}`}>
          {list.loading || list.items.length === 0 ? (
            <div role="list"><ListBody inbox={inbox} renderItem={() => null} /></div>
          ) : (
            groups.map((group) => {
              if (group.items.length === 0 && group.key !== 'unclaimed') return null;
              const collapsed = group.collapsible && !closedOpen;
              const title = group.title[english ? 1 : 0];
              return (
                <section key={group.key} className={s.group} aria-label={title}>
                  {group.collapsible ? (
                    <button type="button" className={s.groupHead} aria-expanded={!collapsed} onClick={() => setClosedOpen((v) => !v)}>
                      <span>{title}</span>
                      <span className={s.groupCount}>{group.items.length}</span>
                      <ChevronDown size={14} aria-hidden="true" className={s.chevron} />
                    </button>
                  ) : (
                    <h3 className={s.groupHead} data-tone={group.key}>
                      <span>{title}</span>
                      <span className={s.groupCount}>{group.items.length}</span>
                    </h3>
                  )}
                  {collapsed ? null : group.items.length === 0 ? (
                    <p className={s.groupEmpty}>{english ? 'Nothing waiting. Well done.' : 'لا شيء ينتظر الاستلام.'}</p>
                  ) : (
                    <div role="list">
                      {group.items.map((conv) => (
                        <div key={conv.id} role="listitem">
                          <button
                            type="button"
                            className={`im-conv-item ${s.row}`}
                            data-active={inbox.selectedId === conv.id ? 'true' : 'false'}
                            onClick={() => inbox.select(conv.id)}
                          >
                            <span className={s.rowTop}>
                              <span className={s.name}>{conv.customer?.full_name || conv.customer?.email || `#${conv.id}`}</span>
                              <span className={s.time}>{inbox.formatTime(conv.last_message_at)}</span>
                            </span>
                            <span className={s.subject}>{conv.subject}</span>
                            <span className={s.rowBottom}>
                              <span className={s.preview}>
                                {group.key === 'others' ? <strong className={s.owner}>{conv.claimed_by.full_name}: </strong> : null}
                                {previewText(conv, english)}
                              </span>
                              {conv.unread_count > 0 ? <span className="im-badge">{conv.unread_count}</span> : null}
                            </span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </aside>

      <div className="im-thread-panel">
        {!active ? (
          <ThreadEmpty english={english} />
        ) : (
          <>
            <div className={s.header}>
              <div className={s.titleWrap}>
              <button type="button" className="im-secondary-btn im-back-btn" onClick={() => inbox.select(null)} aria-label={english ? 'Back to support list' : 'العودة إلى قائمة الدعم'}>
                <BackIcon size={16} aria-hidden="true" />
              </button>
              <div className={s.headerMain}>
                <h2 className={s.headerSubject}>{active.subject}</h2>
                <p className={s.headerMeta}>
                  <span>{active.customer?.full_name}</span>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr">{active.customer?.email}</span>
                  {active.linked_record ? (
                    <span className="im-pill" data-tone="link">{inbox.linkedLabel(active.linked_record)}</span>
                  ) : null}
                </p>
              </div>
              </div>
              {inbox.can.close ? (
                <button type="button" className="im-secondary-btn" disabled={inbox.busy} onClick={inbox.act.close}>
                  {english ? 'Close' : 'إغلاق'}
                </button>
              ) : null}
            </div>
            <MessageList inbox={inbox} />
            {inbox.banner ? (
              <ReplyBanner inbox={inbox} withReopen />
            ) : (
              <>
                <ClaimBar inbox={inbox} />
                <ReplyComposer inbox={inbox} />
              </>
            )}
          </>
        )}
      </div>

      <StartDialog inbox={inbox} />
    </div>
  );
}

function ClaimBar({ inbox }) {
  const { english, active, claim, can, act, busy } = inbox;
  const name = active.claimed_by?.full_name;
  let text;
  if (!active.claimed_by) {
    text = english ? 'Nobody has claimed this yet. Claim it so replies do not clash.' : 'لم يستلمها أحد بعد. استلمها حتى لا تتضارب الردود.';
  } else if (claim.isClaimedByMe) {
    text = english ? `Claimed by ${name} (you)` : `مستلمة بواسطة ${name} (أنت)`;
  } else {
    text = english ? `Claimed by ${name}` : `مستلمة بواسطة ${name}`;
  }
  return (
    <div className={s.claimBar} data-tone={active.claimed_by ? 'claimed' : 'unclaimed'}>
      <span className={s.claimText}>{text}</span>
      <span className={s.claimActions}>
        {can.claim ? (
          <button type="button" className="im-primary-btn" disabled={busy} onClick={act.claim}>
            {english ? 'Claim conversation' : 'استلام المحادثة'}
          </button>
        ) : null}
        {can.takeover ? (
          <button type="button" className="im-secondary-btn" disabled={busy} onClick={act.takeover}>
            {english ? 'Take over' : 'تولّي الاستلام'}
          </button>
        ) : null}
        {can.release ? (
          <button type="button" className={s.textBtn} disabled={busy} onClick={act.release}>
            {english ? 'Release' : 'إلغاء الاستلام'}
          </button>
        ) : null}
      </span>
    </div>
  );
}

function StartDialog({ inbox }) {
  const { english, start } = inbox;
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (start.open && !dialog.open) dialog.showModal();
    if (!start.open && dialog.open) dialog.close();
  }, [start.open]);

  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby="layout-b-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!start.submitting) start.cancel();
      }}
    >
      <form className={s.dialogForm} onSubmit={start.submit}>
        <div className={s.dialogHeader}>
          <h2 id="layout-b-dialog-title" className={s.dialogTitle}>{english ? 'New support thread' : 'محادثة دعم جديدة'}</h2>
          <button type="button" className={s.close} onClick={start.cancel} aria-label={english ? 'Cancel' : 'إلغاء'} disabled={start.submitting}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className={s.dialogBody}>
          <StartFields inbox={inbox} />
          <StartMessageAndPhoto inbox={inbox} />
        </div>
      </form>
    </dialog>
  );
}
