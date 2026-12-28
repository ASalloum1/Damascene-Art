// Parts of the «دعم العملاء» tab (#230 layout B), with the #251 B composer (#166).
import { useEffect, useRef } from 'react';
import { MessageSquare } from 'lucide-react';
import { focusWasLost } from '../focusWasLost.js';
import { ReplyComposer } from '../replyComposer/ReplyComposer.jsx';
import { toLatinDigits } from '../toLatinDigits.mjs';
import StartPhotoField from './StartPhotoField.jsx';
import StartCustomerPicker from './StartCustomerPicker.jsx';
import { formatPhotoSize, START_PHOTO_ACCEPT } from './useStartPhoto.js';
import { linkedRecordLabel } from './supportInboxText.js';
import s from './SupportInboxParts.module.css';
import Button from '../ui/Button.jsx';
import EmptyList from '../ui/EmptyList.jsx';
import ui from '../ui/controls.module.css';

export function SupportReplyComposer({ inbox }) {
  const { english, reply } = inbox;
  const addPhoto = english ? 'Attach image' : 'إرفاق صورة';
  return (
    <ReplyComposer
      english={english}
      talk={inbox.selectedId}
      claimed={inbox.active.claimed_by?.id}
      className="im-composer"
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

/** The locked or closed notice that replaces the reply row; the closed one carries «إعادة فتح». */
export function ReplyBanner({ inbox }) {
  const { english, banner, can, act, busy } = inbox;
  const box = useRef(null);
  // It took the place of the pressed «إغلاق».
  useEffect(() => {
    if (!busy && focusWasLost()) box.current.querySelector('button')?.focus();
  }, [busy]);
  if (!banner) return null;
  return (
    <div ref={box} className={s.banner} role="status">
      <span>{banner.text}</span>
      {banner.kind === 'closed' && can.reopen ? (
        <Button size="sm" disabled={busy} onClick={act.reopen}>{english ? 'Reopen' : 'إعادة فتح'}</Button>
      ) : null}
    </div>
  );
}

/** What the list shows while it loads or when it has no conversations. */
export function ListStatus({ english, loading, searching, onClear }) {
  if (loading) {
    return <p className="im-talk-note" role="status">{english ? 'Loading support inbox…' : 'جارٍ تحميل صندوق الدعم…'}</p>;
  }
  return (
    <EmptyList
      icon={MessageSquare}
      english={english}
      filtered={searching}
      noMatch={english ? 'No conversations match your search' : 'لا توجد محادثات مطابقة للبحث'}
      onClear={onClear}
      none={english ? 'No support conversations' : 'لا توجد محادثات دعم'}
      hint={english
        ? 'What registered customers send from the contact page appears here.'
        : 'تظهر هنا رسائل العملاء المسجّلين من صفحة «تواصل معنا».'}
    />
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
          <span className="im-about"><bdi>
            {linkedRecordLabel({ type: start.link.linkedType, reference: `#${start.link.linkedId}`, order_type: start.link.orderType }, english)}
          </bdi></span>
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
