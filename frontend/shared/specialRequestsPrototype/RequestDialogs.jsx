// PROTOTYPE ONLY (#244, round 3). The dialogs on a request: accept (the price agreed with
// the customer is required), reject, close, cancel an accepted request (admin only, 68),
// and «تم التسليم» with the amount actually collected (#263, defaulting to the agreed
// price). Reject and close are separate buttons on the request page, each with its own
// dialog and an optional reason or note (owner, follow-up 36; 11ب). A native modal
// <dialog>, like the review dialogs in the staff apps; it stays open with the error when
// the save fails.

import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Archive, Ban, CheckCircle2, PackageCheck, Undo2, X } from 'lucide-react';
import { formatMoney, requestReference } from './requestsModel.js';
import { budgetText } from './RequestParts.jsx';
import p from './RequestParts.module.css';
import s from './RequestDialogs.module.css';

const COPY = {
  accept: {
    icon: CheckCircle2,
    title: ['قبول الطلب', 'Accept the request'],
    lead: [
      'أدخل السعر الذي اتفقت عليه مع الزبون. بعد القبول ينتقل الطلب إلى «قيد التنفيذ» بمرحلة «قيد التجهيز».',
      'Enter the price you agreed with the customer. Once accepted, the request moves to Being executed, at Preparing.',
    ],
    field: ['السعر المتفق عليه مع الزبون ($)', 'Price agreed with the customer ($)'],
    submit: ['قبول الطلب', 'Accept'],
    tone: 'primary',
    amount: true,
  },
  reject: {
    icon: Ban,
    title: ['رفض الطلب', 'Reject the request'],
    lead: [
      'المتجر لن ينفّذ هذا الطلب. يخرج من اللوحة إلى السجلّ، ويراه الزبون «مرفوض» في «طلباتي» مع السبب إن كتبته.',
      'The store will not make this request. It leaves the board for the log, and the customer sees it as Rejected in My orders, with the reason if you write one.',
    ],
    field: ['سبب الرفض (اختياري، يراه الزبون)', 'Reason (optional, the customer sees it)'],
    submit: ['رفض الطلب', 'Reject'],
    tone: 'danger',
  },
  close: {
    icon: Archive,
    title: ['إغلاق الطلب', 'Close the request'],
    lead: [
      'انتهى الاستفسار، أو قرّر الزبون عدم المتابعة. يخرج الطلب من اللوحة إلى السجلّ، ويراه الزبون «مغلق».',
      'The inquiry ended, or the customer chose not to go on. The request leaves the board for the log, and the customer sees it as Closed.',
    ],
    field: ['ملاحظة (اختيارية، للفريق فقط)', 'Note (optional, for the team only)'],
    submit: ['إغلاق الطلب', 'Close'],
    tone: 'neutral',
  },
  cancel: {
    icon: Undo2,
    title: ['إلغاء الطلب المقبول', 'Cancel the accepted request'],
    lead: [
      'يتوقف تنفيذ الطلب ويخرج من اللوحة إلى السجلّ. يبقى السعر المتفق عليه مسجّلاً، ويراه الزبون «ملغي».',
      'Work on the request stops and it leaves the board for the log. The agreed price stays on record, and the customer sees it as Cancelled.',
    ],
    field: ['سبب الإلغاء (اختياري)', 'Reason (optional)'],
    submit: ['إلغاء الطلب', 'Cancel the request'],
    tone: 'danger',
    keep: ['تراجع', 'Keep it'],
  },
  deliver: {
    icon: PackageCheck,
    title: ['تم التسليم', 'Mark as delivered'],
    lead: [
      'سجّل المبلغ الذي قبضته فعلاً من الزبون. يُحتسب في السجلّ بتاريخ اليوم، ويخرج الطلب من اللوحة.',
      'Record the amount you actually received from the customer. The log counts it on today’s date, and the request leaves the board.',
    ],
    field: ['المبلغ المقبوض ($)', 'Amount received ($)'],
    submit: ['تأكيد التسليم', 'Confirm delivery'],
    tone: 'primary',
    amount: true,
  },
};

const parseAmount = (value) => {
  const number = Number(String(value).replace(/[,\s$]/g, ''));
  return Number.isFinite(number) ? number : NaN;
};

/**
 * @param kind 'accept' | 'reject' | 'close' | 'cancel' | 'deliver', or null when the dialog is shut.
 * @param actions from useRequestActions
 */
export default function RequestDialog({ kind, request, english, actions, onClose }) {
  const ref = useRef(null);
  const open = Boolean(kind && request);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={s.dialog}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}
    >
      {open ? <DialogBody key={`${kind}:${request.key}`} kind={kind} request={request} english={english} actions={actions} onClose={onClose} /> : null}
    </dialog>
  );
}

function DialogBody({ kind, request, english, actions, onClose }) {
  const copy = COPY[kind];
  const t = ([ar, en]) => (english ? en : ar);
  const id = useId();
  const agreed = request.decision?.price ?? null;
  const [value, setValue] = useState(kind === 'deliver' && agreed ? String(agreed) : '');
  const [error, setError] = useState(null);
  const busy = actions.busyKey === `decision:${request.key}`;
  const saveFailed = actions.errorKey === request.key;
  const Icon = copy.icon;

  async function submit(event) {
    event.preventDefault();
    let saved;
    if (copy.amount) {
      const amount = parseAmount(value);
      if (!value.trim() || !(amount > 0)) {
        setError(kind === 'accept'
          ? t(['أدخل السعر المتفق عليه، رقماً أكبر من صفر.', 'Enter the agreed price, a number above zero.'])
          : t(['أدخل المبلغ المقبوض، رقماً أكبر من صفر.', 'Enter the amount received, a number above zero.']));
        return;
      }
      setError(null);
      saved = await actions[kind](request, amount);
    } else {
      saved = await actions[kind](request, value.trim());
    }
    if (saved) onClose();
  }

  let hint = null;
  if (kind === 'accept') {
    hint = budgetText(request, english)
      ? t([`ميزانية الزبون: ${budgetText(request, false)}`, `Customer’s budget: ${budgetText(request, true)}`])
      : t(['لم يحدد الزبون ميزانية.', 'The customer gave no budget.']);
  } else if (kind === 'deliver') {
    hint = t([
      `السعر المتفق عليه ${formatMoney(agreed, false)}. غيّر المبلغ إن قبضت غيره.`,
      `The agreed price is ${formatMoney(agreed, true)}. Change the amount if you received a different one.`,
    ]);
  } else if (kind === 'cancel') {
    hint = t([
      `قُبل بسعر ${formatMoney(agreed, false)}. إن كان الزبون قد دفع شيئاً فاتفق معه على ردّه.`,
      `Accepted at ${formatMoney(agreed, true)}. If the customer paid anything, agree its refund with them.`,
    ]);
  }

  return (
    <form className={s.body} onSubmit={submit} noValidate aria-labelledby={`${id}-title`}>
      <header className={s.head}>
        <span className={s.headIcon} data-tone={copy.tone}><Icon size={18} aria-hidden="true" /></span>
        <div>
          <h2 id={`${id}-title`} className={s.title}>{t(copy.title)}</h2>
          <p className={s.ref}>{requestReference(request, english)} · <bdi>{request.organization?.name ?? request.customer.name}</bdi></p>
        </div>
        <button type="button" className={s.close} onClick={onClose} aria-label={english ? 'Close' : 'إغلاق'}>
          <X size={18} aria-hidden="true" />
        </button>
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
            onChange={(event) => { setValue(event.target.value); setError(null); }}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
            placeholder="0"
            autoFocus
          />
        ) : (
          <textarea id={`${id}-value`} rows={3} value={value} onChange={(event) => setValue(event.target.value)} maxLength={300} aria-describedby={hint ? `${id}-hint` : undefined} />
        )}
        {hint ? <span id={`${id}-hint`} className={s.hint}>{hint}</span> : null}
        {error ? <span id={`${id}-error`} className={s.error} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</span> : null}
      </label>

      {saveFailed && !busy ? (
        <p className={s.error} role="alert">
          <AlertTriangle size={14} aria-hidden="true" />
          {t(['لم يُحفظ. تحقق من الاتصال ثم أعد المحاولة.', 'Not saved. Check the connection and try again.'])}
        </p>
      ) : null}

      <footer className={s.foot}>
        <button type="button" className={p.btn} data-tone="ghost" onClick={onClose}>{copy.keep ? t(copy.keep) : (english ? 'Cancel' : 'إلغاء')}</button>
        <button type="submit" className={p.btn} data-tone={copy.tone} disabled={busy}>
          {busy ? (english ? 'Saving...' : 'جارٍ الحفظ...') : t(copy.submit)}
        </button>
      </footer>
    </form>
  );
}
