// Parts every support-tab layout uses (#230 prototype). The reply row carries the
// owner's fixes: one level for the attach button, the text box and an icon-only send.

import { ImagePlus, Lock, MessageSquare, Send, X } from 'lucide-react';
import { formatPhotoSize } from '../supportStartPhoto/useStartPhoto.js';
import StartPhotoVariantA from '../supportStartPhoto/StartPhotoVariantA.jsx';
import StartPhotoVariantB from '../supportStartPhoto/StartPhotoVariantB.jsx';
import StartPhotoVariantC from '../supportStartPhoto/StartPhotoVariantC.jsx';
import s from './InboxParts.module.css';

const PHOTO_CONTROLS = { A: StartPhotoVariantA, B: StartPhotoVariantB, C: StartPhotoVariantC };

export function ReplyComposer({ inbox }) {
  const { english, reply } = inbox;
  return (
    <form className={s.composer} onSubmit={reply.send}>
      {reply.imageFile && reply.imagePreviewUrl ? (
        <div className={s.chip}>
          <img src={reply.imagePreviewUrl} alt="" className={s.chipThumb} />
          <span className={s.chipText}>
            <span className={s.chipName} dir="auto" title={reply.imageFile.name}>{reply.imageFile.name}</span>
            <span className={s.chipSize}>{formatPhotoSize(reply.imageFile.size, english)}</span>
          </span>
          <button type="button" className={s.iconBtn} aria-label={english ? 'Remove image' : 'إزالة الصورة'} onClick={reply.clearImage}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div className={s.row}>
        <input
          ref={reply.fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="im-file-input"
          aria-label={english ? 'Support attachment file' : 'ملف صورة الدعم'}
          onChange={(e) => reply.setImageFile(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          className={s.iconBtn}
          onClick={() => reply.fileInputRef.current?.click()}
          aria-label={english ? 'Attach image' : 'إرفاق صورة'}
          title={english ? 'Attach image' : 'إرفاق صورة'}
        >
          <ImagePlus size={18} aria-hidden="true" />
        </button>
        <textarea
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

export function MessageList({ inbox }) {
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
              <span className="im-msg-meta">
                {msg.sender?.full_name || ''}
                {isStaffMsg ? (english ? ' (shown as Support Team)' : ' (يظهر كـ فريق الدعم)') : ''}
                {' · '}
                {inbox.formatTime(msg.created_at)}
              </span>
            </div>
          );
        })
      )}
      <div ref={thread.endRef} />
    </div>
  );
}

/** The locked or closed notice that replaces the reply row, with the action that lifts it. */
export function ReplyBanner({ inbox, withReopen = false }) {
  const { english, banner, can, act, busy } = inbox;
  if (!banner) return null;
  return (
    <div className={s.banner} role="status">
      <span>{banner.text}</span>
      {withReopen && banner.kind === 'closed' && can.reopen ? (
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

export function ListBody({ inbox, renderItem, items = inbox.list.items }) {
  const { english, list } = inbox;
  if (list.loading) {
    return (
      <div className="im-empty-box" role="status">
        <p>{english ? 'Loading support inbox...' : 'جارٍ تحميل صندوق الدعم...'}</p>
      </div>
    );
  }
  if (items.length === 0) {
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
  return items.map((conv) => <div key={conv.id} role="listitem">{renderItem(conv)}</div>);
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
          disabled={start.submitting}
          required
        >
          <option value="">{english ? 'Choose registered customer...' : 'اختر زبوناً مسجّلاً...'}</option>
          {start.customers.map((c) => (
            <option key={c.id} value={c.id}>{c.full_name} ({c.email})</option>
          ))}
        </select>
      </label>
      <label className={s.field}>
        <span className={s.fieldLabel}>{english ? 'Subject' : 'الموضوع'}</span>
        <input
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
    </>
  );
}

/** The message, the chosen photo control (`?photo=`) and the start/cancel actions. */
export function StartMessageAndPhoto({ inbox }) {
  const { english, start, photoControl } = inbox;
  const Control = PHOTO_CONTROLS[photoControl] ?? StartPhotoVariantB;
  return (
    <div className={s.field}>
      <span className={s.fieldLabel} aria-hidden="true">{english ? 'First message' : 'الرسالة الأولى'}</span>
      <Control
        english={english}
        photo={start.photo}
        body={start.body}
        onBodyChange={start.setBody}
        submitting={start.submitting}
        onCancel={start.cancel}
      />
    </div>
  );
}

export function initials(name) {
  return (name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export function previewText(conv, english) {
  return conv.last_message?.body
    || (conv.last_message?.attachments?.length
      ? (english ? 'Image attachment' : 'صورة مرفقة')
      : (english ? 'No messages yet' : 'لا توجد رسائل بعد'));
}

/** One short phrase for a row: who has it, or that it waits or is closed. */
export function claimPhrase(conv, inbox) {
  const { english, currentUserId } = inbox;
  if (conv.status === 'closed') return { tone: 'muted', text: english ? 'Closed' : 'مغلقة' };
  if (!conv.claimed_by) return { tone: 'danger', text: english ? 'Unclaimed' : 'غير مستلمة' };
  if (Number(conv.claimed_by.id) === Number(currentUserId)) return { tone: 'accent', text: english ? 'Claimed by you' : 'مستلمة منك' };
  return { tone: 'muted', text: english ? `With ${conv.claimed_by.full_name}` : `مع ${conv.claimed_by.full_name}` };
}
