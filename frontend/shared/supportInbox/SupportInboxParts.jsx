// Parts of the «دعم الزبائن» tab (#230, approved layout B). The reply row keeps the
// owner's fixes: the attach button, the text box and an icon-only send on one level.
// Refs travel as their own props, never inside `inbox`.

import TruncatedValue from '../TruncatedValue.jsx';
import { ImagePlus, Lock, MessageSquare, Send, X } from 'lucide-react';
import StartPhotoField from './StartPhotoField.jsx';
import { formatPhotoSize } from './useStartPhoto.js';
import { formatSupportTime, linkedRecordLabel } from './supportInboxText.js';
import s from './SupportInboxParts.module.css';

export function ReplyComposer({ inbox, fileInputRef }) {
  const { english, reply } = inbox;
  return (
    <form className={s.composer} onSubmit={reply.send}>
      {reply.imageFile && reply.imagePreviewUrl ? (
        <div className={s.chip}>
          <img src={reply.imagePreviewUrl} alt="" className={s.chipThumb} />
          <span className={s.chipText}>
            <span className={s.chipName} title={reply.imageFile.name}><TruncatedValue>{reply.imageFile.name}</TruncatedValue></span>
            <span className={s.chipSize}>{formatPhotoSize(reply.imageFile.size, english)}</span>
          </span>
          <button type="button" className={s.iconBtn} aria-label={english ? 'Remove image' : 'إزالة الصورة'} onClick={reply.clearImage}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div className={s.row}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="im-file-input"
          aria-label={english ? 'Support attachment file' : 'ملف صورة الدعم'}
          onChange={(e) => reply.setImageFile(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          className={s.iconBtn}
          onClick={reply.openPicker}
          aria-label={english ? 'Attach image' : 'إرفاق صورة'}
          title={english ? 'Attach image' : 'إرفاق صورة'}
        >
          <ImagePlus size={18} aria-hidden="true" />
        </button>
        <textarea
          dir="auto"
          className={s.input}
          rows={1}
          value={reply.body}
          onChange={(e) => reply.setBody(e.target.value)}
          placeholder={english ? 'Reply as Support Team...' : 'اكتب ردّاً باسم فريق الدعم...'}
          aria-label={english ? 'Support reply text' : 'نص رد الدعم'}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void reply.send(e);
            }
          }}
        />
        <button
          type="submit"
          className={s.sendBtn}
          disabled={reply.sending || (!reply.body.trim() && !reply.imageFile)}
          aria-label={english ? 'Send' : 'إرسال'}
          title={english ? 'Send' : 'إرسال'}
        >
          <Send size={18} aria-hidden="true" className={s.sendIcon} />
        </button>
      </div>
    </form>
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
      {thread.loading ? (
        <div className="im-empty-box" role="status">
          <p>{english ? 'Loading messages...' : 'جارٍ تحميل الرسائل...'}</p>
        </div>
      ) : thread.messages.length === 0 ? (
        <div className="im-empty-box">
          <p>{english ? 'No messages in this support thread yet.' : 'لا توجد رسائل في محادثة الدعم بعد.'}</p>
        </div>
      ) : (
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
        <button type="button" className="im-primary-btn" disabled={busy} onClick={act.reopen}>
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
export function ListStatus({ english, loading }) {
  if (loading) {
    return (
      <div className="im-empty-box" role="status">
        <p>{english ? 'Loading support inbox...' : 'جارٍ تحميل صندوق الدعم...'}</p>
      </div>
    );
  }
  return (
    <div className="im-empty-box">
      <MessageSquare size={28} aria-hidden="true" />
      <h2 className="im-empty-title">{english ? 'No support conversations' : 'لا توجد محادثات دعم'}</h2>
      <p>
        {english
          ? 'Registered customer Contact Us messages and proactive support threads appear here.'
          : 'تظهر هنا محادثات تواصل معنا للزبائن المسجّلين ومحادثات الدعم الاستباقية.'}
      </p>
    </div>
  );
}

/** Customer and subject, with labels above the fields. */
export function StartFields({ inbox }) {
  const { english, start } = inbox;
  return (
    <>
      <label className={s.field}>
        <span className={s.fieldLabel}>{english ? 'Customer' : 'الزبون'}</span>
        <select
          className="im-select"
          value={start.customerId}
          onChange={(e) => start.setCustomerId(e.target.value)}
          aria-label={english ? 'Select customer' : 'اختر الزبون'}
          disabled={start.submitting || Boolean(start.link)}
          required
        >
          <option value="">{english ? 'Choose registered customer...' : 'اختر زبوناً مسجّلاً...'}</option>
          {start.customers.map((c) => (
            <option key={c.id} value={c.id}>{c.full_name} ({c.email})</option>
          ))}
        </select>
      </label>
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
            className="im-search-input"
            value={start.subject}
            onChange={(e) => start.setSubject(e.target.value)}
            placeholder={english ? 'What is this conversation about?' : 'عن ماذا تتحدث مع الزبون؟'}
            aria-label={english ? 'Support subject' : 'موضوع الدعم'}
            disabled={start.submitting}
            required
          />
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
        submitting={start.submitting}
        onCancel={start.cancel}
      />
    </div>
  );
}
