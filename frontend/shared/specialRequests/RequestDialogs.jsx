// The dialogs on a request (spec #245, prototype round 4). Each button opens the dialog
// that does what its label says:
// - «أرسل السعر للعميل»: the price, and the message that carries it to the customer's
//   conversation about this request, prefilled with the price and editable;
// - «العميل وافق»: the agreed price, starting from the price sent, editable;
// - «تم التسليم»: the amount received, starting from the agreed price (#263);
// - «رفض الطلب», «إغلاق الطلب», «إلغاء الطلب»: an optional reason or note.
// A native modal <dialog>, like the review dialogs in the staff apps; it stays open with the
// error when the save fails.

import { useCallback, useId, useRef, useState } from 'react';
import { AlertTriangle, Archive, Ban, PackageCheck, ThumbsUp, Undo2 } from 'lucide-react';
import SendIcon from '../SendIcon.jsx';
import StaffDialogClose from '../StaffDialogClose.jsx';
import { focusFirstInvalid } from '../focusFirstInvalid.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { useUnsavedChanges } from '../unsavedChanges.js';
import { formatMoney, quoteMessage, requestKind, requestReference } from './requestsModel.js';
import { budgetText } from './RequestParts.jsx';
import p from './RequestParts.module.css';
import s from './RequestDialogs.module.css';

const COPY = {
  quote: {
    icon: SendIcon,
    title: ['أرسل السعر للعميل', 'Send the price to the customer'],
    lead: [
      'تصل الرسالة إلى العميل في محادثة هذا الطلب، وينتقل الطلب إلى «بانتظار العميل» حتى يوافق.',
      'The message reaches the customer in this request’s conversation, and the request moves to “Customer’s turn” until they approve.',
    ],
    field: ['السعر ($)', 'Price ($)'],
    submit: ['أرسل السعر', 'Send the price'],
    tone: 'primary',
    amount: true,
  },
  accept: {
    icon: ThumbsUp,
    title: ['العميل وافق على السعر', 'The customer approved the price'],
    lead: [
      'يُقبل الطلب بهذا السعر، وينتقل إلى «قيد التنفيذ» بمرحلة «قيد التجهيز».',
      'The request is accepted at this price and moves to “Being made”, at Preparing.',
    ],
    field: ['السعر المتفق عليه ($)', 'Agreed price ($)'],
    // The button repeats what the title says happened (round-4 test, 13 Dec 2026).
    submit: ['تأكيد: العميل وافق', 'Confirm: customer approved'],
    tone: 'primary',
    amount: true,
  },
  deliver: {
    icon: PackageCheck,
    title: ['تسليم الطلب', 'Deliver the request'],
    lead: [
      'سجّل المبلغ الذي قبضته فعلاً عند التسليم. يخرج الطلب من اللوحة، ويظهر قبض المبلغ في السجلّ ويدخل في مجموع الفترة.',
      'Record the amount you actually received at delivery. The request leaves the board; the payment shows in the log and counts in the period’s total.',
    ],
    field: ['المبلغ المقبوض ($)', 'Amount received ($)'],
    submit: ['تأكيد التسليم', 'Confirm delivery'],
    tone: 'primary',
    amount: true,
  },
  reject: {
    icon: Ban,
    title: ['رفض الطلب', 'Reject the request'],
    lead: [
      'المتجر لن ينفّذ هذا الطلب. يخرج من اللوحة ويظهر رفضه في السجلّ، ويراه العميل «مرفوض» في «طلباتي».',
      'The store will not make this request. It leaves the board, the rejection shows in the log, and the customer sees Rejected in My orders.',
    ],
    field: ['سبب الرفض (اختياري)', 'Reason (optional)'],
    hint: ['يراه العميل مع الرفض، ويُحفظ في السجلّ.', 'The customer sees it with the rejection; it is kept in the log.'],
    submit: ['رفض الطلب', 'Reject the request'],
    tone: 'danger',
  },
  close: {
    icon: Archive,
    title: ['إغلاق الطلب', 'Close the request'],
    lead: [
      'انتهى الاستفسار، أو قرّر العميل عدم المتابعة. يخرج الطلب من اللوحة ويظهر إغلاقه في السجلّ، ويراه العميل «مغلق» في «طلباتي».',
      'The inquiry ended, or the customer chose not to go on. The request leaves the board, the closing shows in the log, and the customer sees Closed in My orders.',
    ],
    field: ['ملاحظة (اختيارية)', 'Note (optional)'],
    hint: ['للفريق فقط: لا يراها العميل.', 'For the team only: the customer does not see it.'],
    submit: ['إغلاق الطلب', 'Close the request'],
    tone: 'neutral',
  },
  cancel: {
    icon: Undo2,
    title: ['إلغاء الطلب', 'Cancel the request'],
    lead: [
      'يتوقف تنفيذ الطلب ويخرج من اللوحة ويظهر إلغاؤه في السجلّ، ويراه العميل «ملغي» في «طلباتي». يبقى السعر المتفق عليه مسجّلاً معه.',
      'The work stops and the request leaves the board, the cancellation shows in the log, and the customer sees Cancelled in My orders. The agreed price stays recorded with it.',
    ],
    field: ['سبب الإلغاء (اختياري)', 'Reason (optional)'],
    hint: ['يُحفظ في السجلّ مع الطلب.', 'It is kept with the request in the log.'],
    submit: ['تأكيد الإلغاء', 'Confirm cancelling'],
    dismiss: ['تراجع', 'Keep it'],
    tone: 'danger',
  },
};

const parseAmount = (value) => {
  const number = Number(String(value).replace(/[,\s$]/g, ''));
  return Number.isFinite(number) ? number : NaN;
};

/** The amount a dialog starts from: the price sent, or the agreed price at delivery. */
function startingAmount(kind, request) {
  const value = kind === 'accept' ? request.quote?.price : kind === 'deliver' ? request.decision?.price : null;
  return value === null || value === undefined ? '' : String(value);
}

/**
 * @param kind 'quote' | 'accept' | 'deliver' | 'reject' | 'close' | 'cancel', or null when shut
 * @param actions from useRequestActions
 * @param onSaved `(request, saved, kind)` after a save, so the board can point at where the card went
 */
export default function RequestDialog({ kind, request, ...props }) {
  if (!kind || !request) return null;
  return <OpenDialog key={`${kind}:${request.key}`} kind={kind} request={request} {...props} />;
}

function OpenDialog({ kind, request, english, actions, onClose, onSaved }) {
  const dialog = useRef(null);
  // Closing it before it leaves the page hands the focus back to the button that opened it.
  const show = useCallback((node) => {
    dialog.current = node;
    node.showModal();
    return () => node.close();
  }, []);
  const copy = COPY[kind];
  const t = ([ar, en]) => (english ? en : ar);
  const id = useId();
  const [value, setValue] = useState(() => startingAmount(kind, request));
  // The quote's message follows the price until the admin writes their own.
  const [message, setMessage] = useState(() => (kind === 'quote' ? quoteMessage(request, null) : ''));
  const [messageEdited, setMessageEdited] = useState(false);
  const [error, setError] = useState(null);
  const busy = actions.busyKey === `${kind === 'deliver' ? 'status' : 'decision'}:${request.key}`;
  const saveFailed = actions.errorKey === request.key;
  const Icon = copy.icon;
  const edited = messageEdited || value !== startingAmount(kind, request);
  const { requestClose } = useUnsavedChanges(edited, onClose);
  const dismiss = busy ? undefined : requestClose;

  function changeAmount(next) {
    setValue(next);
    setError(null);
    if (kind === 'quote' && !messageEdited) {
      const amount = parseAmount(next);
      setMessage(quoteMessage(request, next.trim() && amount > 0 ? amount : null));
    }
  }

  async function submit(event) {
    event.preventDefault();
    let saved;
    if (copy.amount) {
      const amount = parseAmount(value);
      if (!value.trim() || !(amount > 0)) {
        setError({
          quote: ['أدخل السعر، رقماً أكبر من صفر.', 'Enter the price, a number above zero.'],
          accept: ['أدخل السعر المتفق عليه، رقماً أكبر من صفر.', 'Enter the agreed price, a number above zero.'],
          deliver: ['أدخل المبلغ المقبوض، رقماً أكبر من صفر.', 'Enter the amount received, a number above zero.'],
        }[kind][english ? 1 : 0]);
        focusFirstInvalid(dialog);
        return;
      }
      setError(null);
      if (kind === 'quote') saved = await actions.quote?.(request, amount, message.trim() || null);
      else if (kind === 'accept') saved = await actions.accept?.(request, amount);
      else saved = await actions.advance?.(request, 'completed', amount);
    } else {
      saved = await actions[kind]?.(request, value.trim());
    }
    onSaved?.(request, saved, kind);
    if (saved) onClose();
  }

  let hint = copy.hint ? t(copy.hint) : null;
  if (kind === 'quote' || kind === 'accept') {
    hint = budgetText(request, english)
      ? t([`ميزانية العميل: ${budgetText(request, false)}`, `Customer’s budget: ${budgetText(request, true)}`])
      : t(['لم يحدد العميل ميزانية.', 'The customer gave no budget.']);
    // A restoration never asks for a budget, so its dialog does not say that one is missing.
    if (requestKind(request) === 'restoration') hint = null;
    if (kind === 'accept' && request.quote) {
      hint = t([
        `السعر المرسل: ${formatMoney(request.quote.price, false)}.`,
        `Price sent: ${formatMoney(request.quote.price, true)}.`,
      ]) + (hint ? ` ${hint}` : '');
    }
  } else if (kind === 'deliver') {
    hint = t([
      `المتفق عليه ${formatMoney(request.decision?.price, false)}. غيّره إن قبضت مبلغاً آخر.`,
      `Agreed ${formatMoney(request.decision?.price, true)}. Change it if you received a different amount.`,
    ]);
  }

  return (
    <dialog
      ref={show}
      className={s.dialog}
      data-staff-popup=""
      aria-labelledby={`${id}-title`}
      onCancel={(event) => { event.preventDefault(); dismiss?.(); }}
      onClick={(event) => { if (event.target === dialog.current) dismiss?.(); }}
    >
      <form className={s.body} data-edited={edited} onSubmit={submit} noValidate>
        <header className={s.head} data-staff-dialog-header="accent">
          <span className={s.headIcon} data-tone={copy.tone}><Icon size={18} aria-hidden="true" /></span>
          <div>
            <h2 id={`${id}-title`} className={s.title}>{t(copy.title)}</h2>
            <p className={s.ref}>{requestReference(request, english)} · <bdi>{request.organization?.name ?? request.customer.name}</bdi></p>
          </div>
          <StaffDialogClose label={english ? 'Close the dialog' : 'إغلاق النافذة'} onClose={dismiss} />
        </header>

        <p className={s.lead}>{t(copy.lead)}</p>

        <label className={s.field} htmlFor={`${id}-value`}>
          <span>{t(copy.field)}</span>
          {copy.amount ? (
            <input
              id={`${id}-value`}
              inputMode="decimal"
              autoComplete="off"
              dir="ltr"
              value={value}
              onChange={(event) => changeAmount(event.target.value)}
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={[hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined}
              placeholder="0"
              autoFocus
            />
          ) : (
            <textarea className="growing-note" dir="auto" placeholder=" " id={`${id}-value`} rows={1} value={value} onChange={(event) => setValue(event.target.value)} maxLength={300} aria-describedby={`${id}-hint`} />
          )}
          {hint ? <span id={`${id}-hint`} className={s.hint}>{isolateMoney(hint)}</span> : null}
          {error ? <span id={`${id}-error`} className={s.error} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</span> : null}
        </label>

        {kind === 'quote' ? (
          <label className={s.field} htmlFor={`${id}-message`}>
            <span>{english ? 'Message to the customer' : 'الرسالة إلى العميل'}</span>
            <textarea
              id={`${id}-message`}
              rows={4}
              dir="auto"
              placeholder=" "
              lang="ar"
              value={message}
              maxLength={5000}
              onChange={(event) => { setMessage(event.target.value); setMessageEdited(true); }}
              aria-describedby={`${id}-message-hint`}
            />
            <span id={`${id}-message-hint`} className={s.hint}>
              {english
                ? 'Written in Arabic, the storefront’s language. Edit it as you like; the price above is what the request records.'
                : 'تُكتب بالعربية، لغة المتجر. عدّلها كما تشاء؛ السعر أعلاه هو ما يُسجَّل مع الطلب.'}
            </span>
          </label>
        ) : null}

        {saveFailed && !busy ? (
          <p className={s.error} role="alert">
            <AlertTriangle size={14} aria-hidden="true" />
            {actions.errorText}
          </p>
        ) : null}

        <footer className={s.foot} data-staff-dialog-footer="">
          <button type="button" className={p.btn} data-tone="ghost" disabled={busy} onClick={requestClose}>{copy.dismiss ? t(copy.dismiss) : (english ? 'Cancel' : 'إلغاء')}</button>
          <button type="submit" className={p.btn} data-tone={copy.tone} disabled={busy}>
            {busy ? (english ? 'Saving…' : 'جارٍ الحفظ…') : t(copy.submit)}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
