// The dialogs on a request, ported from the approved prototype (#244, 59788eac): accept
// (the price agreed with the customer is required), end it without accepting, and record
// an amount actually collected. Ending offers both ways a request ends before acceptance
// (owner, 11 Dec 2026): «مرفوض» (the store declines it) and «مغلق» (the inquiry ended, or
// the customer chose not to go on), each with an optional note; ported from bc84f058,
// proposed by the prototype session and pending the owner's look. A native modal <dialog>,
// like the review dialogs in the staff apps; it stays open with the error when the save fails.
// «إلغاء الطلب» (cancel an accepted request before delivery, #260) has no prototype: it reuses
// the ending dialog's note field, pending the owner's look. SEAM(#263): the payment save.

import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Archive, Ban, CheckCircle2, CircleSlash, Wallet, X } from 'lucide-react';
import { collectedAmount, formatMoney, requestReference } from './requestsModel.js';
import { budgetText } from './RequestParts.jsx';
import p from './RequestParts.module.css';
import s from './RequestDialogs.module.css';

const COPY = {
  accept: {
    icon: CheckCircle2,
    title: ['قبول الطلب', 'Accept the request'],
    lead: [
      'أدخل السعر الذي اتفقت عليه مع الزبون. بعد القبول يصبح الطلب «قيد التجهيز» ويتابع مراحل الطلبات الإلكترونية.',
      'Enter the price you agreed with the customer. Once accepted, the request is Preparing and follows the online-order stages.',
    ],
    field: ['السعر المتفق عليه مع الزبون ($)', 'Price agreed with the customer ($)'],
    submit: ['قبول الطلب', 'Accept'],
    tone: 'primary',
  },
  reject: {
    icon: Ban,
    title: ['رفض الطلب', 'Reject the request'],
    lead: [
      'يخرج الطلب من اللوحة إلى السجلّ، ويراه الزبون «مرفوض» في «طلباتي».',
      'The request leaves the board for the log, and the customer sees it as Rejected in My orders.',
    ],
    field: ['سبب الرفض (اختياري)', 'Reason (optional)'],
    submit: ['رفض الطلب', 'Reject'],
    tone: 'danger',
    choice: ['رفض', 'Reject'],
    choiceHint: ['المتجر لن ينفّذ هذا الطلب.', 'The store will not make this request.'],
    hint: ['يُحفظ السبب في السجلّ مع الطلب.', 'The reason is kept with the request in the log.'],
  },
  close: {
    icon: Archive,
    title: ['إغلاق الطلب', 'Close the request'],
    lead: [
      'يخرج الطلب من اللوحة إلى السجلّ، ويراه الزبون «مغلق» في «طلباتي».',
      'The request leaves the board for the log, and the customer sees it as Closed in My orders.',
    ],
    field: ['ملاحظة (اختيارية)', 'Note (optional)'],
    submit: ['إغلاق الطلب', 'Close'],
    tone: 'neutral',
    choice: ['إغلاق', 'Close'],
    choiceHint: ['انتهى الاستفسار، أو قرّر الزبون عدم المتابعة.', 'The inquiry ended, or the customer chose not to go on.'],
    hint: ['تُحفظ الملاحظة في السجلّ مع الطلب.', 'The note is kept with the request in the log.'],
  },
  cancel: {
    icon: CircleSlash,
    title: ['إلغاء الطلب', 'Cancel the request'],
    lead: [
      'يتوقف تنفيذ الطلب ويخرج من اللوحة إلى السجلّ، ويراه الزبون «ملغي» في «طلباتي». يبقى السعر المتفق عليه مسجّلاً مع الطلب.',
      'The request stops, leaves the board for the log, and the customer sees it as Cancelled in My orders. The agreed price stays recorded with it.',
    ],
    field: ['سبب الإلغاء (اختياري)', 'Reason (optional)'],
    submit: ['تأكيد الإلغاء', 'Confirm cancelling'],
    dismiss: ['تراجع', 'Keep it'],
    tone: 'danger',
    hint: ['يُحفظ السبب في السجلّ مع الطلب.', 'The reason is kept with the request in the log.'],
  },
  payment: {
    icon: Wallet,
    title: ['تسجيل مبلغ محصّل', 'Record a collected amount'],
    lead: [
      'سجّل ما استلمته فعلاً من الزبون لهذا الطلب، دفعة أو المبلغ كله. يدخل في مجموع الفترة في السجلّ.',
      'Record what you actually received from the customer for this request, a part or all of it. It counts in the log’s period total.',
    ],
    field: ['المبلغ المحصّل ($)', 'Amount collected ($)'],
    submit: ['تسجيل المبلغ', 'Record'],
    tone: 'primary',
  },
};

const parseAmount = (value) => {
  const number = Number(String(value).replace(/[,\s$]/g, ''));
  return Number.isFinite(number) ? number : NaN;
};

/**
 * @param kind 'accept' | 'reject' | 'close' | 'cancel' | 'payment', or null when the dialog is shut.
 *   'reject' and 'close' open the same dialog with that ending chosen.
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

const ENDINGS = ['reject', 'close'];

function DialogBody({ kind: openedAs, request, english, actions, onClose }) {
  const [kind, setKind] = useState(openedAs);
  const ending = ENDINGS.includes(kind);
  // A note, not an amount: the two endings and cancelling.
  const noted = ending || kind === 'cancel';
  const copy = COPY[kind];
  const t = ([ar, en]) => (english ? en : ar);
  const id = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState(null);
  const busy = actions.busyKey === `${kind === 'payment' ? 'payment' : 'decision'}:${request.key}`;
  const saveFailed = actions.errorKey === request.key;
  const left = kind === 'payment' ? Math.max(0, (request.decision?.price ?? 0) - collectedAmount(request)) : null;
  const Icon = copy.icon;

  async function submit(event) {
    event.preventDefault();
    let saved;
    if (noted) {
      const save = { close: actions.close, reject: actions.reject, cancel: actions.cancel }[kind];
      saved = await save?.(request, value.trim());
    } else {
      const amount = parseAmount(value);
      if (!value.trim() || !(amount > 0)) {
        setError(kind === 'accept'
          ? t(['أدخل السعر المتفق عليه، رقماً أكبر من صفر.', 'Enter the agreed price, a number above zero.'])
          : t(['أدخل المبلغ المحصّل، رقماً أكبر من صفر.', 'Enter the amount collected, a number above zero.']));
        return;
      }
      if (kind === 'payment' && amount > left) {
        setError(t([
          `المبلغ أكبر من المتبقي على الزبون (${formatMoney(left, false)}).`,
          `That is more than the customer still owes (${formatMoney(left, true)}).`,
        ]));
        return;
      }
      setError(null);
      saved = kind === 'accept' ? await actions.accept?.(request, amount) : await actions.recordPayment?.(request, amount);
    }
    if (saved) onClose();
  }

  const hint = kind === 'accept'
    ? (budgetText(request, english)
      ? t([`ميزانية الزبون: ${budgetText(request, false)}`, `Customer’s budget: ${budgetText(request, true)}`])
      : t(['لم يحدد الزبون ميزانية.', 'The customer gave no budget.']))
    : kind === 'payment'
      ? t([
        `المتفق عليه ${formatMoney(request.decision.price, false)}، والمتبقي ${formatMoney(left, false)}.`,
        `Agreed ${formatMoney(request.decision.price, true)}, ${formatMoney(left, true)} left to collect.`,
      ])
      : t(copy.hint);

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

      {ending ? (
        <fieldset className={s.endings}>
          <legend>{english ? 'How did the request end?' : 'كيف انتهى الطلب؟'}</legend>
          {ENDINGS.map((option) => {
            const OptionIcon = COPY[option].icon;
            return (
              <label key={option} className={s.ending} data-tone={COPY[option].tone}>
                <input type="radio" name={`${id}-ending`} value={option} checked={kind === option} onChange={() => setKind(option)} />
                <OptionIcon size={16} aria-hidden="true" />
                <span>
                  <strong>{t(COPY[option].choice)}</strong>
                  <span>{t(COPY[option].choiceHint)}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : null}

      <p className={s.lead}>{t(copy.lead)}</p>

      <label className={s.field} htmlFor={`${id}-value`}>
        <span>{t(copy.field)}</span>
        {noted ? (
          <textarea id={`${id}-value`} rows={3} value={value} onChange={(event) => setValue(event.target.value)} maxLength={300} />
        ) : (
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
        )}
        <span id={`${id}-hint`} className={s.hint}>{hint}</span>
        {error ? <span id={`${id}-error`} className={s.error} role="alert"><AlertTriangle size={14} aria-hidden="true" />{error}</span> : null}
      </label>

      {saveFailed && !busy ? (
        <p className={s.error} role="alert">
          <AlertTriangle size={14} aria-hidden="true" />
          {actions.errorText}
        </p>
      ) : null}

      <footer className={s.foot}>
        <button type="button" className={p.btn} data-tone="ghost" onClick={onClose}>{copy.dismiss ? t(copy.dismiss) : (english ? 'Cancel' : 'إلغاء')}</button>
        <button type="submit" className={p.btn} data-tone={copy.tone} disabled={busy}>
          {busy ? (english ? 'Saving...' : 'جارٍ الحفظ...') : t(copy.submit)}
        </button>
      </footer>
    </form>
  );
}
