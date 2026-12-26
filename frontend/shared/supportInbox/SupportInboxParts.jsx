// Parts of the «دعم العملاء» tab (#230 layout B), with the #251 B composer (#166).
import { Lock, MessageSquare } from 'lucide-react';
import LoadFailure from '../LoadFailure.jsx';
import NoSearchMatch from '../NoSearchMatch.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import { ReplyComposer } from '../replyComposer/ReplyComposer.jsx';
import { toLatinDigits } from '../toLatinDigits.mjs';
import StartPhotoField from './StartPhotoField.jsx';
import StartCustomerPicker from './StartCustomerPicker.jsx';
import { formatPhotoSize, START_PHOTO_ACCEPT } from './useStartPhoto.js';
import { formatSupportTime, linkedRecordLabel } from './supportInboxText.js';
import s from './SupportInboxParts.module.css';
import ui from '../ui/controls.module.css';

export function SupportReplyComposer({ inbox }) {
  const { english, reply } = inbox;
  const addPhoto = english ? 'Attach image' : 'إرفاق صورة';
  return (
    <ReplyComposer
      english={english}
      className={`im-composer ${s.composer}`}
      body={reply.body}
      onBodyChange={reply.setBody}
      image={reply.imageFile}
      imageSize={reply.imageFile ? formatPhotoSize(reply.imageFile.size, english) : null}
      onPick={reply.setImageFile}
      sending={reply.sending}
      onSend={reply.send}
      accept={START_PHOTO_ACCEPT}
      titles={{
        addPhoto,
        send: english ? 'Send' : 'إرسال',
        image: reply.imageFile ? toLatinDigits(reply.imageFile.name) : undefined,
      }}
      labels={{
        addPhoto,
        photoFile: english ? 'Support attachment file' : 'ملف صورة الدعم',
        removePhoto: english ? 'Remove image' : 'إزالة الصورة',
        replyPlaceholder: english ? 'Reply as Support Team…' : 'اكتب ردّاً باسم فريق الدعم…',
        replyLabel: english ? 'Support reply text' : 'نص رد الدعم',
      }}
    />
  );
}

export function MessageList({ inbox, endRef }) {
  const { english, thread } = inbox;
  return (
    <div className={`im-messages ${s.messages}`} aria-live="polite">
      <p className={s.recordNote}>
        <Lock size={12} aria-hidden="true" />
        <span>{english ? 'Immutable support record' : 'سجل دعم ثابت'}</span>
      </p>
      {thread.error ? (
        <LoadFailure
          inPanel
          compact
          title={english ? 'Could not load the messages' : 'تعذّر تحميل الرسائل'}
          cause={apiErrorMessage(thread.error, { lang: english ? 'en' : 'ar' })}
          onRetry={thread.retry}
          retrying={thread.loading}
        />
      ) : null}
      {thread.loading ? (
        <div className="im-empty-box" role="status">
          <p>{english ? 'Loading messages…' : 'جارٍ تحميل الرسائل…'}</p>
        </div>
      ) : thread.messages.length === 0 ? (thread.error ? null : (
        <div className="im-empty-box">
          <p>{english ? 'No messages in this support thread yet.' : 'لا توجد رسائل في محادثة الدعم بعد.'}</p>
        </div>
      )) : (
        thread.messages.map((msg) => {
          const isStaffMsg = msg.sender_role === 'support_team';
          return (
            <div key={msg.id} className="im-msg-row" data-own={isStaffMsg ? 'true' : 'false'}>
              <div className="im-bubble">
                {msg.body ? <p className="im-msg-text" dir="auto">{msg.body}</p> : null}
                {(msg.attachments ?? []).map((att) => (
                  <button
                    key={att.id}
                    type="button"
                    className="im-msg-image-btn"
                    aria-label={english
                      ? `Open image preview: ${att.original_name || 'Support attachment'}`
                      : `فتح معاينة الصورة: ${att.original_name || 'مرفق دعم'}`}
                    onClick={(e) => thread.onOpenLightbox?.(att.url, e.currentTarget)}
                  >
                    <img src={att.url} alt={att.original_name || (english ? 'Support attachment' : 'مرفق دعم')} className="im-msg-image" />
                  </button>
                ))}
              </div>
              {/* <bdi> keeps a Latin name from pulling the date apart in the Arabic line. */}
              <span className="im-msg-meta">
                <bdi>{msg.sender?.full_name || ''}</bdi>
                {isStaffMsg ? (english ? ' (shown as Support Team)' : ' (يظهر كـ فريق الدعم)') : ''}
                {' · '}
                <bdi>{formatSupportTime(msg.created_at, english)}</bdi>
              </span>
            </div>
          );
        })
      )}
      <div ref={endRef} />
    </div>
  );
}

/** The locked or closed notice that replaces the reply row; the closed one carries «إعادة فتح». */
export function ReplyBanner({ inbox }) {
  const { english, banner, can, act, busy } = inbox;
  if (!banner) return null;
  return (
    <div className={s.banner} role="status">
      <span>{banner.text}</span>
      {banner.kind === 'closed' && can.reopen ? (
        <button type="button" className={`${ui.primary} ${ui.sm}`} disabled={busy} onClick={act.reopen}>
          {english ? 'Reopen' : 'إعادة فتح'}
        </button>
      ) : null}
    </div>
  );
}

export function ThreadEmpty({ english }) {
  return (
    <div className="im-empty-box">
      <MessageSquare size={32} aria-hidden="true" />
      <h2 className="im-empty-title">{english ? 'Select a support conversation' : 'اختر محادثة دعم لعرضها'}</h2>
      <p>
        {english
          ? 'Claim a thread to coordinate replies with the other support manager.'
          : 'استلم المحادثة لتجنّب تضارب الردود مع مسؤول الدعم الآخر.'}
      </p>
    </div>
  );
}

/** What the list shows while it loads or when it has no conversations. */
export function ListStatus({ english, loading, searching }) {
  if (loading) {
    return (
      <div className="im-empty-box" role="status">
        <p>{english ? 'Loading support inbox…' : 'جارٍ تحميل صندوق الدعم…'}</p>
      </div>
    );
  }
  if (searching) {
    return <NoSearchMatch>{english ? 'No conversations match your search' : 'لا توجد محادثات مطابقة للبحث'}</NoSearchMatch>;
  }
  return (
    <div className="im-empty-box">
      <MessageSquare size={28} aria-hidden="true" />
      <h2 className="im-empty-title">{english ? 'No support conversations' : 'لا توجد محادثات دعم'}</h2>
      <p>
        {english
          ? 'Registered customer Contact Us messages and proactive support threads appear here.'
          : 'تظهر هنا محادثات تواصل معنا للعملاء المسجّلين ومحادثات الدعم الاستباقية.'}
      </p>
    </div>
  );
}

/** Customer and subject, with labels above the fields. */
export function StartFields({ inbox }) {
  const { english, start } = inbox;
  return (
    <>
      <StartCustomerPicker
        english={english}
        customers={start.customers}
        value={start.customerId}
        onChange={start.setCustomerId}
        disabled={start.submitting || Boolean(start.link)}
        failed={Boolean(start.customersError)}
        error={start.errors.customer}
      />
      {start.link ? (
        // The server names a conversation about a record after it («طلب مخصص #12»).
        <div className={s.field}>
          <span className={s.fieldLabel}>{english ? 'About' : 'بخصوص'}</span>
          <span className="im-pill-row">
            <span className="im-pill" data-tone="link">
              {linkedRecordLabel({ type: start.link.linkedType, reference: `#${start.link.linkedId}`, order_type: start.link.orderType }, english)}
            </span>
          </span>
        </div>
      ) : (
        <label className={s.field}>
          <span className={s.fieldLabel}>{english ? 'Subject' : 'الموضوع'}</span>
          <input
            dir="auto"
            type="text"
            className={ui.field}
            value={start.subject}
            onChange={(e) => start.setSubject(e.target.value)}
            placeholder={english ? 'What is this conversation about?' : 'عن ماذا تتحدث مع العميل؟'}
            aria-label={english ? 'Support subject' : 'موضوع الدعم'}
            aria-invalid={start.errors.subject ? true : undefined}
            aria-describedby={start.errors.subject ? 'support-start-subject-error' : undefined}
            disabled={start.submitting}
            required
          />
          {start.errors.subject ? <span id="support-start-subject-error" className={s.fieldError} role="alert">{start.errors.subject}</span> : null}
        </label>
      )}
    </>
  );
}

/** The first message, its optional photo and the start and cancel actions. */
export function StartMessageAndPhoto({ inbox, photoInputRef }) {
  const { english, start } = inbox;
  return (
    <div className={s.field}>
      <span className={s.fieldLabel} aria-hidden="true">{english ? 'First message' : 'الرسالة الأولى'}</span>
      <StartPhotoField
        english={english}
        photo={start.photo}
        inputRef={photoInputRef}
        body={start.body}
        onBodyChange={start.setBody}
        bodyError={start.errors.body}
        submitting={start.submitting}
      />
    </div>
  );
}
