// The windows on a request (#245, round 4; #404). Each button opens the one that does what its label says:
// - «أرسل السعر للعميل»: the price, and the message that carries it to the customer's conversation about this request,
//   prefilled with the price and editable;
// - «العميل وافق»: the agreed price, starting from the price sent, editable;
// - «تم الشحن»: only the question, since the customer reads the new stage and it cannot be taken back (owner, 2026-12-27);
// - «تم التسليم»: the amount received, starting from the agreed price (#263);
// - «رفض الطلب», «إغلاق الطلب», «إلغاء الطلب»: an optional reason or note.
// A window stays open with the error when the save fails.

import { useId, useRef, useState } from 'react';
import { focusFirstInvalid } from '../focusFirstInvalid.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { countWords } from '../countWords.mjs';
import { isMoneyAmount } from '../moneyAmount.mjs';
import { toLatinDecimal } from '../toLatinDigits.mjs';
import Button from '../ui/Button.jsx';
import c from '../ui/controls.module.css';
import InputField from '../ui/InputField.jsx';
import Modal from '../ui/Modal.jsx';
import TextArea from '../ui/TextArea.jsx';
import { useUnsavedChanges } from '../unsavedChanges.js';
import { budgetText } from './RequestParts.jsx';
import { formatMoney, namesAmount, quoteMessage, repriceMessage, requestKind, requestReference, totalQuantity, whoSent } from './requestsModel.js';
import s from './RequestDialogs.module.css';

const COPY = {
  quote: {
    title: ['أرسل السعر للعميل', 'Send the price to the customer'],
    lead: ['تصل الرسالة إلى العميل في محادثة هذا الطلب، وينتظر الطلب موافقته.', 'The message reaches the customer in this request’s conversation, and the request waits for their approval.'],
    field: ['السعر ($)', 'Price ($)'],
    wrong: ['أدخل السعر، رقماً أكبر من صفر بمنزلتين عشريتين كحد أقصى.', 'Enter the price, a number above zero with up to two decimals.'],
    submit: ['أرسل السعر', 'Send the price'],
    amount: true,
  },
  accept: {
    title: ['العميل وافق على السعر', 'The customer approved the price'],
    lead: ['يُقبل الطلب بهذا السعر ويبدأ تجهيزه.', 'The request is accepted at this price, and preparing begins.'],
    field: ['السعر المتفق عليه ($)', 'Agreed price ($)'],
    wrong: ['أدخل السعر المتفق عليه، رقماً أكبر من صفر بمنزلتين عشريتين كحد أقصى.', 'Enter the agreed price, a number above zero with up to two decimals.'],
    // The button repeats what the title says happened (round-4 test, 13 Dec 2026).
    submit: ['تأكيد: العميل وافق', 'Confirm: customer approved'],
    amount: true,
  },
  ship: {
    title: ['شحن الطلب', 'Ship the request'],
    lead: [
      'يرى العميل «في الطريق إليك» في «طلباتي»، ولا تصله رسالة بذلك. لا يعود الطلب بعدها إلى «قيد التجهيز»، ويبقى إلغاؤه ممكناً حتى التسليم.',
      'The customer sees On its way to you in My orders, and gets no message about it. The request cannot go back to Preparing after that; it can still be cancelled until it is delivered.',
    ],
    submit: ['تأكيد الشحن', 'Confirm shipping'],
  },
  deliver: {
    title: ['تسليم الطلب', 'Deliver the request'],
    lead: ['اكتب المبلغ الذي قبضته فعلاً. يخرج الطلب من اللوحة، ويُحسب المبلغ في السجلّ.', 'Enter the amount you actually received. The request leaves the board, and the amount counts in the log.'],
    field: ['المبلغ المقبوض ($)', 'Amount received ($)'],
    wrong: ['أدخل المبلغ المقبوض، رقماً أكبر من صفر بمنزلتين عشريتين كحد أقصى.', 'Enter the amount received, a number above zero with up to two decimals.'],
    submit: ['تأكيد التسليم', 'Confirm delivery'],
    amount: true,
  },
  reject: {
    title: ['رفض الطلب', 'Reject the request'],
    lead: ['المتجر لن ينفّذ هذا الطلب. يراه العميل «مرفوض» في «طلباتي».', 'The store will not make this request. The customer sees Rejected in My orders.'],
    field: ['سبب الرفض (اختياري)', 'Reason (optional)'],
    hint: ['يراه العميل مع الرفض.', 'The customer sees it with the rejection.'],
    submit: ['رفض الطلب', 'Reject the request'],
    danger: true,
  },
  close: {
    title: ['إغلاق الطلب', 'Close the request'],
    lead: ['انتهى الاستفسار، أو لم يتابع العميل. يراه العميل «مغلق» في «طلباتي».', 'The inquiry ended, or the customer did not go on. The customer sees Closed in My orders.'],
    field: ['ملاحظة (اختيارية)', 'Note (optional)'],
    hint: ['للفريق فقط: لا يراها العميل.', 'For the team only: the customer does not see it.'],
    submit: ['إغلاق الطلب', 'Close the request'],
  },
  cancel: {
    title: ['إلغاء الطلب', 'Cancel the request'],
    lead: ['يتوقف تنفيذ الطلب، ويراه العميل «ملغي» في «طلباتي». يبقى السعر المتفق عليه مسجّلاً معه.', 'The work stops, and the customer sees Cancelled in My orders. The agreed price stays recorded with it.'],
    field: ['سبب الإلغاء (اختياري)', 'Reason (optional)'],
    hint: ['للفريق فقط، ويُحفظ في السجلّ.', 'For the team only; it is kept in the log.'],
    submit: ['تأكيد الإلغاء', 'Confirm cancelling'],
    dismiss: ['تراجع', 'Keep it'],
    danger: true,
  },
};

/** What was typed as a number, or null: «$1,200» is 1200 too. */
function typedAmount(value) {
  const plain = toLatinDecimal(String(value)).replace(/[\s$]|,(?=\d{3}(?!\d))/g, '');
  return isMoneyAmount(plain) ? Number(plain) : null;
}

/** The amount a window starts from: the price sent, or the agreed price at delivery. */
function startingAmount(kind, request) {
  const value = kind === 'accept' ? request.quote?.price : kind === 'deliver' ? request.decision?.price : null;
  return value === null || value === undefined ? '' : String(value);
}

/** What helps with the amount: what it is for, the price sent, the budget, or the price agreed on. */
function amountHint(kind, request, english) {
  const t = (ar, en) => (english ? en : ar);
  if (kind === 'deliver') {
    return t(`المتفق عليه ${formatMoney(request.decision?.price)}. غيّره إن قبضت مبلغاً آخر.`, `Agreed ${formatMoney(request.decision?.price)}. Change it if you received a different amount.`);
  }
  const budget = budgetText(request, english);
  const pieces = totalQuantity(request.items);
  const lines = [];
  if (pieces > 1) lines.push(t(`للطلب كله: ${countWords('piece', pieces)}.`, `For the whole request: ${countWords('piece', pieces, 'en')}.`));
  if (kind === 'accept' && request.quote) lines.push(t(`السعر المرسل: ${formatMoney(request.quote.price)}.`, `Price sent: ${formatMoney(request.quote.price)}.`));
  if (budget) {
    const whole = request.budget?.basis === 'unit' && pieces > 1 ? formatMoney(request.budget.amount * pieces) : null;
    lines.push(whole
      ? t(`ميزانية العميل: ${budget}، أي ${whole} للطلب كله.`, `Customer’s budget: ${budget}, so ${whole} for the whole request.`)
      : t(`ميزانية العميل: ${budget}.`, `Customer’s budget: ${budget}.`));
  }
  // A restoration never asks for a budget, so its window does not say that one is missing.
  else if (requestKind(request) !== 'restoration') lines.push(t('لم يحدد العميل ميزانية.', 'The customer gave no budget.'));
  return lines.join(' ') || null;
}

/**
 * @param kind 'quote' | 'accept' | 'ship' | 'deliver' | 'reject' | 'close' | 'cancel', or null when shut
 * @param actions from useRequestActions
 * @param onSaved `(request, kind)` after a save, so the board can point at where the card went
 */
export default function RequestDialog({ kind, request, ...props }) {
  if (!kind || !request) return null;
  return <OpenDialog key={`${kind}:${request.key}`} kind={kind} request={request} {...props} />;
}

function OpenDialog({ kind, request, english, actions, onClose, onSaved }) {
  const copy = COPY[kind];
  const t = ([ar, en]) => (english ? en : ar);
  const id = useId();
  const form = useRef(null);
  const field = useRef(null);
  const [value, setValue] = useState(() => startingAmount(kind, request));
  // The quote's message follows the price, and the price in the admin's own words does too: the customer agrees to what
  // the message says.
  const [message, setMessage] = useState(() => (kind === 'quote' ? quoteMessage(request, null) : ''));
  const [messageEdited, setMessageEdited] = useState(false);
  const [named, setNamed] = useState(null);
  const [error, setError] = useState(null);
  const [messageError, setMessageError] = useState(null);
  const busy = actions.busy(`${kind === 'ship' || kind === 'deliver' ? 'status' : 'decision'}:${request.key}`);
  // Only what this window tried: the request may still carry the refusal of its last one.
  const [tried, setTried] = useState(false);
  const saveError = tried && !busy ? actions.errorFor(request) : null;
  const edited = messageEdited || value !== startingAmount(kind, request);
  const { requestClose, closeSaved } = useUnsavedChanges(edited, onClose);

  // The button that opened it may have gone with the stage. Then the focus goes to the open request, to its card in the
  // column it moved to, to the card that took its place, or to the notice that it left.
  const [opener] = useState(() => {
    const by = document.activeElement;
    const card = by?.closest('article');
    return { by, beside: [card?.nextElementSibling, card?.previousElementSibling].map((other) => other?.querySelector('[data-request]')) };
  });
  const giveBack = () => {
    const own = (place) => document.querySelector(`[data-${place}="${request.id}"]`);
    const places = [opener.by === document.body ? null : opener.by, own('request-open'), own('request'), ...opener.beside, own('request-left')];
    return places.find((place) => place?.isConnected && place.getClientRects().length > 0) ?? document.getElementById('main-content');
  };

  function changeAmount(next) {
    setValue(next);
    setError(null);
    if (kind !== 'quote') return;
    setMessageError(null);
    const amount = typedAmount(next);
    if (!messageEdited) setMessage(quoteMessage(request, amount));
    else if (amount !== null) setMessage(repriceMessage(message, named, amount));
    if (amount !== null || !messageEdited) setNamed(amount);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const amount = copy.amount ? typedAmount(value) : null;
    if (copy.amount && amount === null) {
      setError(t(copy.wrong));
      focusFirstInvalid(form);
      return;
    }
    if (message.trim() && !namesAmount(message, amount)) {
      setMessageError(english ? `The message does not say ${formatMoney(amount)}. Write the price in it, so the customer knows what to approve.` : `لا تذكر الرسالة ${formatMoney(amount)}. اكتب السعر فيها ليعرف العميل على ماذا يوافق.`);
      focusFirstInvalid(form);
      return;
    }
    const save = {
      quote: () => actions.quote(request, amount, message.trim() || null),
      accept: () => actions.accept(request, amount),
      ship: () => actions.advance(request, 'shipped'),
      deliver: () => actions.advance(request, 'completed', amount),
    }[kind] ?? (() => actions[kind](request, value.trim()));
    setTried(true);
    if (!await save()) return;
    onSaved(request, kind);
    closeSaved();
  }

  return (
    <Modal
      isOpen size="sm" testId="request-dialog" onClose={busy ? undefined : requestClose} initialFocus={field} finalFocus={giveBack}
      lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}
      title={t(copy.title)}
      subtitle={<>{requestReference(request, english)} · <bdi>{whoSent(request)}</bdi></>}
      footer={(
        <>
          <Button variant="outline" disabled={busy} onClick={requestClose}>{t(copy.dismiss ?? ['إلغاء', 'Cancel'])}</Button>
          <Button type="submit" form={`${id}-form`} variant={copy.danger ? 'danger' : 'primary'} loading={busy}>{t(copy.submit)}</Button>
        </>
      )}
    >
      <form ref={form} id={`${id}-form`} className={s.form} data-edited={edited} onSubmit={submit} noValidate>
        <p className={s.lead}>{t(copy.lead)}</p>
        {copy.amount ? (
          <InputField
            ref={field} label={t(copy.field)} inputMode="decimal" autoComplete="off" dir="ltr" placeholder="0"
            value={value} onChange={(event) => changeAmount(event.target.value)} error={error} hint={isolateMoney(amountHint(kind, request, english))}
          />
        ) : copy.field ? (
          <TextArea ref={field} label={t(copy.field)} autoGrow value={value} onChange={(event) => setValue(event.target.value)} maxLength={300} hint={t(copy.hint)} />
        ) : null}
        {kind === 'quote' ? (
          <TextArea
            label={english ? 'Message to the customer' : 'الرسالة إلى العميل'} rows={4} value={message} maxLength={5000}
            onChange={(event) => { setMessage(event.target.value); setMessageEdited(true); setMessageError(null); }}
            error={isolateMoney(messageError)}
            hint={english ? 'Written in Arabic, the storefront’s language. The price above is what the request records.' : 'السعر أعلاه هو ما يُسجَّل مع الطلب.'}
          />
        ) : null}
        {saveError ? <p className={c.error} role="alert">{saveError}</p> : null}
      </form>
    </Modal>
  );
}
