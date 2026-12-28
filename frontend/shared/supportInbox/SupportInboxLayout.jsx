// The «دعم العملاء» tab (#230, approved layout B, prototype dda614cd). The list is grouped by what needs doing (waiting
// to be claimed, claimed by you, with a colleague, closed), and in a group who waits for an answer comes first (#404).
// Claiming sits right above the reply box; the header keeps only close. «محادثة دعم جديدة» opens in a native <dialog>.

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, MessageSquare } from 'lucide-react';
import TruncatedValue from '../TruncatedValue.jsx';
import StaffDialogClose from '../StaffDialogClose.jsx';
import ConversationBar from '../ConversationBar.jsx';
import LoadFailure from '../LoadFailure.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import { countWords } from '../countWords.mjs';
import { focusWasLost } from '../focusWasLost.js';
import { ageOf } from '../home/homeModel.mjs';
import { BackToList, ConversationRow, Talk, TalkHead } from '../messages/Conversation.jsx';
import Button from '../ui/Button.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import { ListStatus, ReplyBanner, SupportReplyComposer, StartFields, StartMessageAndPhoto } from './SupportInboxParts.jsx';
import { StartActions } from './StartPhotoField.jsx';
import { linkedRecordLabel, supportGroups, waitForAnswer, waitsForMe, waitsForUs } from './supportInboxText.js';
import s from './SupportInboxLayout.module.css';

const isOurs = (message) => message.sender_role === 'support_team';

/** Who said the last word in a row, when it was one of us. */
function speakerOf(message, me, english) {
  if (!message || !isOurs(message)) return null;
  if (Number(message.sender?.id) === Number(me)) return english ? 'You' : 'أنت';
  return <bdi>{message.sender?.full_name}</bdi>;
}

export default function SupportInboxLayout({ inbox, photoInputRef, startFormRef }) {
  const { english, list, start, active } = inbox;
  const [closedOpen, setClosedOpen] = useState(false);
  const groups = supportGroups(list.items, inbox.currentUserId);
  const searching = list.search.trim() !== '';
  const backLabel = english ? 'Back to support list' : 'العودة إلى قائمة الدعم';

  return (
    <div
      className="im-layout"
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

        <div className="im-conv-list">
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
            list.error ? null : <ListStatus english={english} loading={list.loading} searching={searching} onClear={() => list.setSearch('')} />
          ) : (
            groups.map((group) => {
              // "Nothing waiting" is about the whole inbox, so not while a search hides rows.
              if (group.items.length === 0 && (searching || group.key !== 'unclaimed')) return null;
              // What a search found among the closed ones is shown, not only counted.
              const collapsed = group.collapsible && !closedOpen && !searching;
              const title = group.title[english ? 1 : 0];
              // Where only some of a group wait, its head says how many: with the other groups they add up to the page's number.
              const waiting = group.items.filter((conv) => waitsForMe(conv, inbox.currentUserId)).length;
              return (
                <section key={group.key} className="im-group" aria-label={title}>
                  {group.collapsible ? (
                    <button type="button" className="im-group-head" aria-expanded={!collapsed} disabled={searching} onClick={() => setClosedOpen((v) => !v)}>
                      <span>{title}</span>
                      <span className="im-group-count">{group.items.length}</span>
                      <ChevronDown size={16} aria-hidden="true" className="im-chevron" />
                    </button>
                  ) : (
                    <h2 className="im-group-head">
                      <span>{title}</span>
                      <span className="im-group-count">{group.items.length}</span>
                      {waiting > 0 && waiting < group.items.length ? <span className="im-group-waiting">{english ? `${waiting} waiting for a reply` : `${waiting} بانتظار الردّ`}</span> : null}
                    </h2>
                  )}
                  {collapsed ? null : group.items.length === 0 ? (
                    <p className="im-group-empty">{english ? 'Nothing waiting. Well done.' : 'لا شيء ينتظر الاستلام.'}</p>
                  ) : (
                    <div role="list">
                      {group.items.map((conv) => (
                        <ConversationRow
                          key={conv.id}
                          english={english}
                          name={conv.customer?.full_name
                            ? <TruncatedValue>{conv.customer.full_name}</TruncatedValue>
                            : <TruncatedValue dir="ltr">{conv.customer?.email || `#${conv.id}`}</TruncatedValue>}
                          second={(
                            <>
                              <TruncatedValue>{conv.subject}</TruncatedValue>
                              {group.key === 'others' ? <span className={s.owner}><bdi>{conv.claimed_by.full_name}</bdi></span> : null}
                            </>
                          )}
                          at={conv.last_message_at}
                          waits={waitsForUs(conv)}
                          mark={waitsForMe(conv, inbox.currentUserId) ? (english ? 'Waiting for a reply' : 'بانتظار الردّ') : null}
                          last={conv.last_message}
                          speaker={speakerOf(conv.last_message, inbox.currentUserId, english)}
                          unread={conv.unread_count}
                          open={inbox.selectedId === conv.id}
                          onOpen={() => inbox.select(conv.id)}
                        />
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
            {inbox.selectedId ? <BackToList english={english} onClick={() => inbox.select(null)} label={backLabel} /> : null}
            <NothingOpen inbox={inbox} searching={searching} />
          </>
        ) : (
          <>
            <TalkHead
              english={english}
              className="im-support-header"
              title={<bdi>{active.subject}</bdi>}
              meta={(
                <>
                  <bdi>{active.customer?.full_name}</bdi>
                  <span aria-hidden="true" className="im-meta-dot">·</span>
                  <bdi dir="ltr">{active.customer?.email}</bdi>
                  <LinkedRecord inbox={inbox} record={active.linked_record} />
                </>
              )}
              back={() => inbox.select(null)}
              backLabel={backLabel}
            >
              {inbox.can.close ? (
                <Button variant="outline" size="sm" disabled={inbox.busy} onClick={inbox.act.close}>{english ? 'Close' : 'إغلاق'}</Button>
              ) : null}
            </TalkHead>
            <Talk
              english={english}
              talk={active.id}
              thread={inbox.thread}
              isOwn={isOurs}
              nameOf={(message) => message.sender?.full_name || ''}
              onOpenPhoto={inbox.thread.onOpenLightbox}
              failed={english ? 'Could not load the messages' : 'تعذّر تحميل الرسائل'}
              none={english ? 'No messages in this support thread yet.' : 'لا توجد رسائل في محادثة الدعم بعد.'}
            />
            {inbox.banner ? (
              <ReplyBanner inbox={inbox} />
            ) : (
              <>
                <ClaimBar inbox={inbox} />
                <SupportReplyComposer inbox={inbox} />
              </>
            )}
          </>
        )}
      </div>

      <StartDialog inbox={inbox} photoInputRef={photoInputRef} formRef={startFormRef} />
    </div>
  );
}

/** What the conversation is about, as the way to it where this person has a page for it. */
function LinkedRecord({ inbox, record }) {
  const { english } = inbox;
  if (!record) return null;
  const go = inbox.recordOpener?.(record);
  const name = linkedRecordLabel(record, english);
  // The server names a conversation about a request after it, so the title over this line says it already.
  const named = inbox.active.subject === name;
  if (!go) return named ? null : <span className="im-about"><bdi>{name}</bdi></span>;
  const label = named ? (english ? 'Open the request' : 'فتح الطلب') : name;
  const Way = english ? ChevronRight : ChevronLeft;
  return <button type="button" className="im-about" onClick={go}><bdi>{label}</bdi><Way size={14} aria-hidden="true" /></button>;
}

/** Before a conversation is opened: how many wait, since when, and the way to the one that waits longest. */
function NothingOpen({ inbox, searching }) {
  const { english, list } = inbox;
  if (inbox.thread.error) {
    return (
      <LoadFailure
        inPanel
        title={english ? 'Could not open this conversation' : 'تعذّر فتح هذه المحادثة'}
        cause={apiErrorMessage(inbox.thread.error, { lang: english ? 'en' : 'ar' })}
        onRetry={inbox.thread.retry}
        retrying={inbox.thread.loading}
      />
    );
  }
  if (list.loading || list.error || inbox.selectedId) return null;
  const waiting = searching ? [] : waitForAnswer(list.items, inbox.currentUserId);
  if (!waiting.length) {
    return <EmptyState icon={MessageSquare} title={english ? 'Select a conversation' : 'اختر محادثة لعرضها'} />;
  }
  const lang = english ? 'en' : 'ar';
  const [oldest] = waiting;
  const count = countWords('conversation', waiting.length, lang);
  const age = ageOf(oldest.last_message_at, new Date(), lang)?.text;
  const name = <bdi>{oldest.customer?.full_name}</bdi>;
  return (
    <EmptyState
      icon={MessageSquare}
      title={english ? `${count} waiting for a reply` : `${count} بانتظار الردّ`}
      description={english ? <>The longest wait: {name}, {age}</> : <>الأقدم انتظاراً: {name}، {age}</>}
      actionLabel={waiting.length > 1 ? (english ? 'Open the oldest' : 'افتح الأقدم') : (english ? 'Open it' : 'افتحها')}
      onAction={() => inbox.select(oldest.id)}
    />
  );
}

function ClaimBar({ inbox }) {
  const { english, active, claim, can, act, busy } = inbox;
  const name = active.claimed_by?.full_name;
  const bar = useRef(null);
  // Claiming leads to the reply field, which takes the focus itself; giving it back leads to claiming.
  useEffect(() => {
    if (!busy && !active.claimed_by && focusWasLost()) bar.current.querySelector('button')?.focus();
  }, [busy, active.claimed_by]);
  let text;
  if (!active.claimed_by) {
    text = english ? 'Nobody has claimed this yet. Claim it so replies do not clash.' : 'لم يستلمها أحد بعد. استلمها حتى لا تتضارب الردود.';
  } else if (claim.isClaimedByMe) {
    text = english ? <>Claimed by <bdi>{name}</bdi> (you)</> : <>مستلمة بواسطة <bdi>{name}</bdi> (أنت)</>;
  } else {
    text = english ? <>Claimed by <bdi>{name}</bdi></> : <>مستلمة بواسطة <bdi>{name}</bdi></>;
  }
  return (
    <div ref={bar} className={s.claimBar} data-tone={active.claimed_by ? 'claimed' : 'unclaimed'}>
      <span className={s.claimText}>{text}</span>
      <span className={s.claimActions}>
        {can.claim ? (
          <Button size="sm" disabled={busy} onClick={act.claim}>{english ? 'Claim conversation' : 'استلام المحادثة'}</Button>
        ) : null}
        {can.takeover ? (
          <Button variant="outline" size="sm" disabled={busy} onClick={act.takeover}>{english ? 'Take over' : 'تولّي الاستلام'}</Button>
        ) : null}
        {can.release ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={act.release}>{english ? 'Release' : 'إلغاء الاستلام'}</Button>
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
