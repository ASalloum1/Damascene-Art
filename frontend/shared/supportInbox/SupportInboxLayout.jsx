// The «دعم العملاء» tab (#230, approved layout B, prototype dda614cd). The list is
// grouped by what needs doing (waiting to be claimed, claimed by you, with a colleague,
// closed). Claiming sits right above the reply box; the header keeps only close.
// «محادثة دعم جديدة» opens in a native <dialog>.

import TruncatedValue from '../TruncatedValue.jsx';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import StaffDialogClose from '../StaffDialogClose.jsx';
import ConversationBar from '../ConversationBar.jsx';
import LoadFailure from '../LoadFailure.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import {
  ListStatus, MessageList, ReplyBanner, SupportReplyComposer, StartFields, StartMessageAndPhoto, ThreadEmpty,
} from './SupportInboxParts.jsx';
import { StartActions } from './StartPhotoField.jsx';
import { formatSupportTime, linkedRecordLabel, previewText, supportGroups } from './supportInboxText.js';
import s from './SupportInboxLayout.module.css';
import ui from '../ui/controls.module.css';

export default function SupportInboxLayout({ inbox, endRef, photoInputRef, startFormRef }) {
  const { english, list, start, active } = inbox;
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const [closedOpen, setClosedOpen] = useState(false);
  const groups = supportGroups(list.items, inbox.currentUserId);
  const searching = list.search.trim() !== '';

  return (
    <div
      className={`im-layout im-inbox ${s.layout}`}
      data-mobile-view={inbox.selectedId ? 'thread' : 'list'}
      data-edited={inbox.reply.edited}
    >
      <section className="im-sidebar" aria-label={english ? 'Customer support inbox' : 'صندوق دعم العملاء'}>
        <ConversationBar
          search={list.search}
          onSearch={list.setSearch}
          placeholder={english ? 'Search support threads…' : 'بحث في دعم العملاء…'}
          searchLabel={english ? 'Search support threads' : 'بحث في دعم العملاء'}
          onStart={start.openForm}
          startLabel={english ? 'New support thread' : 'محادثة دعم جديدة'}
        />

        <div className={`im-conv-list ${s.list}`}>
          {list.error ? (
            <LoadFailure
              inPanel
              compact
              title={english ? 'Could not load the support conversations' : 'تعذّر تحميل محادثات الدعم'}
              cause={apiErrorMessage(list.error, { lang: english ? 'en' : 'ar' })}
              onRetry={list.retry}
              retrying={list.loading}
            />
          ) : null}
          {list.items.length === 0 ? (
            list.error ? null : <ListStatus english={english} loading={list.loading} searching={searching} />
          ) : (
            groups.map((group) => {
              // "Nothing waiting" is about the whole inbox, so not while a search hides rows.
              if (group.items.length === 0 && (searching || group.key !== 'unclaimed')) return null;
              const collapsed = group.collapsible && !closedOpen;
              const title = group.title[english ? 1 : 0];
              return (
                <section key={group.key} className={s.group} aria-label={title}>
                  {group.collapsible ? (
                    <button type="button" className={s.groupHead} aria-expanded={!collapsed} onClick={() => setClosedOpen((v) => !v)}>
                      <span>{title}</span>
                      <span className={`${s.groupCount} centred-digits`}>{group.items.length}</span>
                      <ChevronDown size={14} aria-hidden="true" className={s.chevron} />
                    </button>
                  ) : (
                    <h2 className={s.groupHead} data-tone={group.key}>
                      <span>{title}</span>
                      <span className={`${s.groupCount} centred-digits`}>{group.items.length}</span>
                    </h2>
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
                              <span className={s.name}>{conv.customer?.full_name ? <TruncatedValue>{conv.customer.full_name}</TruncatedValue> : <TruncatedValue dir="ltr">{conv.customer?.email || `#${conv.id}`}</TruncatedValue>}</span>
                              <span className={s.time}>{formatSupportTime(conv.last_message_at, english)}</span>
                            </span>
                            <span className={s.subject}><TruncatedValue>{conv.subject}</TruncatedValue></span>
                            <span className={s.rowBottom}>
                              <span className={s.preview}>
                                {group.key === 'others' ? <strong className={s.owner}><TruncatedValue>{conv.claimed_by.full_name}</TruncatedValue>:</strong> : null}
                                {conv.last_message?.body ? <TruncatedValue>{conv.last_message.body}</TruncatedValue> : previewText(conv, english)}
                              </span>
                              {conv.unread_count > 0 ? <span className="im-badge centred-digits">{conv.unread_count}</span> : null}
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
      </section>

      <div className="im-thread-panel">
        {!active ? (
          <>
            <div className="im-empty-header" aria-hidden="true" />
            <ThreadEmpty english={english} />
          </>
        ) : (
          <>
            <div className={`im-support-header ${s.header}`}>
              <div className={s.titleWrap}>
                <button type="button" className={`${ui.outline} ${ui.sm} im-back-btn`} onClick={() => inbox.select(null)} aria-label={english ? 'Back to support list' : 'العودة إلى قائمة الدعم'}>
                  <BackIcon size={16} aria-hidden="true" />
                </button>
                <div className={s.headerMain}>
                  <h2 className={s.headerSubject}><bdi>{active.subject}</bdi></h2>
                  <p className={s.headerMeta}>
                    <span><bdi>{active.customer?.full_name}</bdi></span>
                    <span aria-hidden="true" className={s.metaDot}>·</span>
                    <span><bdi dir="ltr">{active.customer?.email}</bdi></span>
                    {active.linked_record ? (
                      <span className="im-pill" data-tone="link">{linkedRecordLabel(active.linked_record, english)}</span>
                    ) : null}
                  </p>
                </div>
              </div>
              {inbox.can.close ? (
                <button type="button" className={`${ui.outline} ${ui.sm}`} disabled={inbox.busy} onClick={inbox.act.close}>
                  {english ? 'Close' : 'إغلاق'}
                </button>
              ) : null}
            </div>
            <div className="im-thread-body">
              <MessageList inbox={inbox} endRef={endRef} />
              {inbox.banner ? (
                <ReplyBanner inbox={inbox} />
              ) : (
                <>
                  <ClaimBar inbox={inbox} />
                  <SupportReplyComposer inbox={inbox} />
                </>
              )}
            </div>
          </>
        )}
      </div>

      <StartDialog inbox={inbox} photoInputRef={photoInputRef} formRef={startFormRef} />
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
          <button type="button" className={`${ui.primary} ${ui.sm}`} disabled={busy} onClick={act.claim}>
            {english ? 'Claim conversation' : 'استلام المحادثة'}
          </button>
        ) : null}
        {can.takeover ? (
          <button type="button" className={`${ui.outline} ${ui.sm}`} disabled={busy} onClick={act.takeover}>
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

function StartDialog({ inbox, photoInputRef, formRef }) {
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
      data-staff-popup=""
      aria-labelledby="support-start-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!start.submitting) void start.cancel();
      }}
    >
      <form ref={formRef} className={s.dialogForm} onSubmit={start.submit} noValidate data-edited={start.edited}>
        <div className={s.dialogHeader} data-staff-dialog-header="accent">
          <h2 id="support-start-dialog-title" className={s.dialogTitle}>{english ? 'New support thread' : 'محادثة دعم جديدة'}</h2>
          <StaffDialogClose label={english ? 'Cancel' : 'إلغاء'} onClose={start.cancel} disabled={start.submitting} />
        </div>
        <div className={s.dialogBody}>
          {start.customersError ? (
            <LoadFailure
              inPanel
              compact
              title={english ? 'Could not load the customers' : 'تعذّر تحميل العملاء'}
              cause={apiErrorMessage(start.customersError, { lang: english ? 'en' : 'ar' })}
              onRetry={start.retryCustomers}
              retrying={start.loadingCustomers}
            />
          ) : null}
          <StartFields inbox={inbox} />
          <StartMessageAndPhoto inbox={inbox} photoInputRef={photoInputRef} />
        </div>
        <StartActions english={english} submitting={start.submitting} onCancel={start.cancel} />
      </form>
    </dialog>
  );
}
