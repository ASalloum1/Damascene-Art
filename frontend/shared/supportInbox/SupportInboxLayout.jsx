// The «دعم الزبائن» tab (#230, approved layout B, prototype dda614cd). The list is
// grouped by what needs doing (waiting to be claimed, claimed by you, with a colleague,
// closed). Claiming sits right above the reply box; the header keeps only close.
// «محادثة دعم جديدة» opens in a native <dialog>.

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, Plus, X } from 'lucide-react';
import {
  ListStatus, MessageList, ReplyBanner, ReplyComposer, StartFields, StartMessageAndPhoto, ThreadEmpty,
} from './SupportInboxParts.jsx';
import { formatSupportTime, linkedRecordLabel, previewText, supportGroups } from './supportInboxText.js';
import s from './SupportInboxLayout.module.css';

export default function SupportInboxLayout({ inbox, endRef, replyFileInputRef, photoInputRef }) {
  const { english, list, start, active } = inbox;
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const [closedOpen, setClosedOpen] = useState(false);
  const groups = supportGroups(list.items, inbox.currentUserId);

  return (
    <div className={`im-layout ${s.layout}`} data-mobile-view={inbox.selectedId ? 'thread' : 'list'}>
      <aside className="im-sidebar" aria-label={english ? 'Customer support inbox' : 'صندوق دعم الزبائن'}>
        <div className={s.sidebarTop}>
          <input
            dir="auto"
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
            <ListStatus english={english} loading={list.loading} />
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
                              <span dir="auto" className={s.name}>{conv.customer?.full_name || conv.customer?.email || `#${conv.id}`}</span>
                              <span className={s.time}>{formatSupportTime(conv.last_message_at, english)}</span>
                            </span>
                            <span dir="auto" className={s.subject}>{conv.subject}</span>
                            <span className={s.rowBottom}>
                              {/* dir="auto": an English preview in the Arabic list keeps its punctuation and is cut at its end. */}
                              <span className={s.preview} dir={conv.last_message?.body ? 'auto' : undefined}>
                                {group.key === 'others' ? (
                                  <>
                                    <strong className={s.owner}><bdi>{conv.claimed_by.full_name}</bdi>: </strong>
                                    {previewText(conv, english)}
                                  </>
                                ) : previewText(conv, english)}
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
            <div className={`im-support-header ${s.header}`}>
              <div className={s.titleWrap}>
                <button type="button" className="im-secondary-btn im-back-btn" onClick={() => inbox.select(null)} aria-label={english ? 'Back to support list' : 'العودة إلى قائمة الدعم'}>
                  <BackIcon size={16} aria-hidden="true" />
                </button>
                <div className={s.headerMain}>
                  <h2 dir="auto" className={s.headerSubject}>{active.subject}</h2>
                  <p className={s.headerMeta}>
                    <span dir="auto">{active.customer?.full_name}</span>
                    <span aria-hidden="true" className={s.metaDot}>·</span>
                    <span dir="ltr">{active.customer?.email}</span>
                    {active.linked_record ? (
                      <span className="im-pill" data-tone="link">{linkedRecordLabel(active.linked_record, english)}</span>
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
            <MessageList inbox={inbox} endRef={endRef} />
            {inbox.banner ? (
              <ReplyBanner inbox={inbox} />
            ) : (
              <>
                <ClaimBar inbox={inbox} />
                <ReplyComposer inbox={inbox} fileInputRef={replyFileInputRef} />
              </>
            )}
          </>
        )}
      </div>

      <StartDialog inbox={inbox} photoInputRef={photoInputRef} />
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
    text = english ? <>Claimed by <bdi>{name}</bdi> (you)</> : <>مستلمة بواسطة <bdi>{name}</bdi> (أنت)</>;
  } else {
    text = english ? <>Claimed by <bdi>{name}</bdi></> : <>مستلمة بواسطة <bdi>{name}</bdi></>;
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

function StartDialog({ inbox, photoInputRef }) {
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
      aria-labelledby="support-start-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!start.submitting) start.cancel();
      }}
    >
      <form className={s.dialogForm} onSubmit={start.submit}>
        <div className={s.dialogHeader}>
          <h2 id="support-start-dialog-title" className={s.dialogTitle}>{english ? 'New support thread' : 'محادثة دعم جديدة'}</h2>
          <button type="button" className={s.close} onClick={start.cancel} aria-label={english ? 'Cancel' : 'إلغاء'} disabled={start.submitting}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className={s.dialogBody}>
          {start.error ? <p className={s.dialogError} role="alert">{start.error}</p> : null}
          <StartFields inbox={inbox} />
          <StartMessageAndPhoto inbox={inbox} photoInputRef={photoInputRef} />
        </div>
      </form>
    </dialog>
  );
}
