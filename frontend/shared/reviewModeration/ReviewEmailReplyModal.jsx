// The private email reply to a review's author, shared by the Admin and online
// manager review pages. The page passes how it sends the email, the subject the draft
// starts with, and the review list's `rules` (the email body's minimum length).

import { useRef, useState } from 'react';
import SendIcon from '../SendIcon.jsx';
import { customerName, localDigits, reviewKey, reviewSubject } from './reviewModerationModel.js';
import { focusFirstInvalid } from '../focusFirstInvalid.mjs';
import { useUnsavedChanges } from '../unsavedChanges.js';
import Button from '../ui/Button.jsx';
import InputField from '../ui/InputField.jsx';
import Modal from '../ui/Modal.jsx';
import TextArea from '../ui/TextArea.jsx';
import styles from './ReviewEmailReplyModal.module.css';

const draftFor = (review, subjectFor) => ({
  key: review ? reviewKey(review) : null,
  subject: review ? subjectFor(review) : '',
  message: '',
  errors: {},
});

export default function ReviewEmailReplyModal({ review, rules, english, subjectFor, send, notify, onClose }) {
  const t = (ar, en) => (english ? en : ar);
  const [draft, setDraft] = useState(() => draftFor(review, subjectFor));
  const [sending, setSending] = useState(false);
  // Another review opened: start its draft from its own subject.
  const key = review ? reviewKey(review) : null;
  if (draft.key !== key) setDraft(draftFor(review, subjectFor));

  const edit = (field) => (event) => setDraft((prev) => ({
    ...prev,
    [field]: event.target.value,
    errors: { ...prev.errors, [field]: '' },
  }));

  const edited = Boolean(review && (draft.message.trim() || draft.subject !== subjectFor(review)));
  const { requestClose } = useUnsavedChanges(edited, onClose);
  const fields = useRef(null);

  async function submit() {
    if (!review || sending) return;
    const subject = draft.subject.trim();
    const message = draft.message.trim();
    const errors = {
      subject: subject ? '' : t('يرجى إدخال موضوع الرسالة', 'Enter a subject for the email'),
      message: !message
        ? t('يرجى كتابة نص الرد', 'Write the reply first')
        : message.length < rules.email_reply_min
          ? t(
            `يجب أن يحتوي الرد على ${localDigits(rules.email_reply_min, false)} ${rules.email_reply_min <= 10 ? 'أحرف' : 'حرفاً'} على الأقل`,
            `The reply needs at least ${rules.email_reply_min} characters`,
          )
          : '',
    };
    if (errors.subject || errors.message) {
      setDraft((prev) => ({ ...prev, errors }));
      focusFirstInvalid(fields);
      return;
    }

    setDraft((prev) => ({ ...prev, errors: {} }));
    setSending(true);
    try {
      await send(review, { subject, message });
      notify?.({ message: t('تم إرسال الرد إلى العميل', 'Reply sent to the customer'), type: 'success' });
      onClose();
    } catch (error) {
      console.error('ReviewEmailReplyModal.submit: email reply failed', {
        reviewId: review.id,
        source: review.source,
        status: error?.status,
      });
      setDraft((prev) => ({
        ...prev,
        errors: { message: t('تعذّر إرسال الرد، حاول مرة أخرى', 'Could not send the reply. Try again.') },
      }));
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      isOpen={!!review}
      onClose={sending ? undefined : requestClose}
      title={t('الرد على التقييم بالبريد الإلكتروني', 'Reply to the review by email')}
      closeLabel={t('إغلاق', 'Close')}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
      size="md"
      closeOnBackdrop={!sending}
      footer={(
        <>
          <Button variant="ghost" onClick={requestClose} disabled={sending}>{t('إلغاء', 'Cancel')}</Button>
          <Button variant="primary" icon={SendIcon} loading={sending} onClick={submit}>{t('إرسال الرد', 'Send reply')}</Button>
        </>
      )}
    >
      {review ? (
        <div ref={fields} className={styles.body} data-edited={edited}>
          <div className={styles.summary}>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>{t('العميل', 'Customer')}</span>
              <span className={styles.metaValue}>{review.customer ? <bdi>{review.customer}</bdi> : customerName(review, english)}</span>
            </div>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>{t('البريد الإلكتروني', 'Email')}</span>
              <span className={styles.metaValue}><bdi dir="ltr">{review.email}</bdi></span>
            </div>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>{review.source === 'product' ? t('المنتج', 'Product') : t('نوع التقييم', 'Review of')}</span>
              <span className={styles.metaValue}>{review.source === 'product' && review.product ? <bdi>{review.product}</bdi> : reviewSubject(review, english)}</span>
            </div>
            <p className={styles.quote} dir="auto">{review.text}</p>
          </div>
          <InputField
            label={t('الموضوع', 'Subject')}
            value={draft.subject}
            onChange={edit('subject')}
            required
            disabled={sending}
            error={draft.errors.subject || undefined}
          />
          <TextArea
            label={t('نص الرد', 'Reply')}
            value={draft.message}
            onChange={edit('message')}
            rows={6}
            required
            disabled={sending}
            error={draft.errors.message || undefined}
            placeholder={t('اكتب رسالتك للعميل (10 أحرف على الأقل)', 'Write your message to the customer (10 characters at least)')}
          />
        </div>
      ) : null}
    </Modal>
  );
}
