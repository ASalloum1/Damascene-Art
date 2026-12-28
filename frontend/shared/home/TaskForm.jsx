import { useEffect, useRef, useState } from 'react';
import { countWords } from '../countWords.mjs';
import { formatMoney, formatNum } from '../dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { isMoneyAmount } from '../moneyAmount.mjs';
import ShippingPriceField from '../ShippingPriceField.jsx';
import { taskField } from '../taskDrafts.mjs';
import Button from '../ui/Button.jsx';
import c from '../ui/controls.module.css';
import AmountInput from './AmountInput.jsx';
import { useHome } from './homeContext.js';
import s from './Home.module.css';

const FORMS = {
  confirm_settlement_receipt: ReceivePayment,
  ship_order: ShipOrder,
  receive_transfer: ReceiveTransfer,
  receive_allocation: ReceivePieces,
  resolve_settlement_shortfall: SettleShortfall,
};

/** The fields under a row whose work needs a number or a reason. They take the keyboard, Enter sends them and Escape folds them. */
export default function TaskForm({ id, task, onClose, ...props }) {
  const Form = FORMS[task.action_type];
  const box = useRef(null);
  // Not under a finger: the screen keyboard would cover the row before it is read.
  useEffect(() => { if (window.matchMedia('(pointer: fine)').matches) box.current.querySelector('input')?.focus(); }, []);
  function onKeyDown(event) {
    if (event.key === 'Escape') onClose();
    // Enter held down on the row's button opens the fields; it must not also send them.
    if (event.key === 'Enter' && event.repeat) event.preventDefault();
  }
  return <div id={id} ref={box} className={s.form} onKeyDown={onKeyDown}><Form task={task} payload={task.action_payload} {...props} /></div>;
}

function Fields({ onSubmit, children }) {
  return (
    <form className={s.fields} noValidate onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
      {children}
    </form>
  );
}

function ReceivePayment({ task, payload, drafts, onType, busy, onAction }) {
  const { lang, t } = useHome();
  const expected = Number(payload.outstanding_amount || payload.sent_amount || 0);
  const limits = { zero: true, max: expected };
  const typed = taskField(drafts, task, 'cash');
  const valid = isMoneyAmount(typed, limits);
  const missing = Math.max(0, expected - Number(typed));
  const submit = () => { if (valid) onAction(task, { settlementId: payload.settlement_id, amount: typed, missing }); };
  return (
    <Fields onSubmit={submit}>
      <div className={s.fieldBox}>
        <label className={c.label} htmlFor={`recv-${task.id}`}>{t('المبلغ الذي عددته', 'The amount you counted')}</label>
        <AmountInput id={`recv-${task.id}`} name="received_amount" value={typed} limits={limits} isEn={lang === 'en'} busy={busy} onChange={(text) => onType(task, 'cash', text)} />
      </div>
      <Button type="submit" loading={busy} disabled={!valid}>
        {valid && Number(typed) === 0 ? t('تسجيل أنها لم تصل', 'Record that it did not come') : t('تأكيد الاستلام', 'Confirm receipt')}
      </Button>
      <p className={s.outcome} data-tone={valid && missing > 0 ? 'warning' : undefined} role="status">
        {!valid ? null : isolateMoney(missing > 0
          ? t(`ناقص ${formatMoney(missing)}: يبقى قيد التحقق ويُبلَّغ مدير المتاجر.`, `${formatMoney(missing)} short: it stays under verification and the stores manager is told.`)
          : t('مطابق للمبلغ المتبقي.', 'Matches what is left.'))}
      </p>
    </Fields>
  );
}

function ShipOrder({ task, payload, drafts, onType, busy, onAction }) {
  const { lang, t } = useHome();
  const text = taskField(drafts, task, 'shippingPrice');
  const price = isMoneyAmount(text, { max: payload.max_agreed_shipping_price }) ? text : null;
  return (
    <Fields onSubmit={() => { if (price) onAction(task, { ...payload, agreedShippingPrice: price }); }}>
      <ShippingPriceField english={lang === 'en'} disabled={busy} maximum={payload.max_agreed_shipping_price} initialText={text}
        onPrice={(_, typed) => onType(task, 'shippingPrice', typed)} />
      <Button type="submit" loading={busy} disabled={!price}>{t('تأكيد الشحن', 'Confirm shipment')}</Button>
    </Fields>
  );
}

function ReceiveTransfer({ payload, ...props }) {
  const { t } = useHome();
  return (
    <CountArrived {...props} sent={Number(payload.sent_quantity || 1)}
      consequence={t('يُسجَّل فرقاً ويُبلَّغ مدير المتاجر.', 'recorded as a difference, and the stores manager is told.')}
      onCount={(quantity) => props.onAction(props.task, { transferId: payload.transfer_id, quantity })} />
  );
}

function ReceivePieces({ payload, ...props }) {
  const { t } = useHome();
  const sent = Number(payload.quantity);
  return (
    <CountArrived {...props} sent={sent} field="arrived"
      consequence={t('يُبلَّغ المرسل ومدير المتاجر، والطلب ينتظر وصول الباقي أو بديلاً عنه.', 'the sender and the stores manager are told, and the order waits for the rest or for another source.')}
      nothing={t('إن لم يصل شيء فلا تؤكّد الاستلام، فالمرسل يستطيع التراجع عن التسليم.', 'If nothing arrived, do not confirm: the sender can undo the handoff.')}
      onCount={(quantity) => props.onAction(props.task, { ...payload, quantity, missing: sent - quantity })} />
  );
}

/**
 * @param field — `quantity` starts with the number that was sent. `arrived` starts empty: «وصل أقل» was pressed, and only a
 *   typed number can be right
 * @param consequence — what becomes of the pieces that are short; `nothing` is what to do when none came
 */
function CountArrived({ task, sent, field = 'quantity', consequence, nothing = null, drafts, onType, busy, onCount }) {
  const { lang, t } = useHome();
  const typed = taskField(drafts, task, field);
  const counted = /^\d+$/.test(typed) ? Number(typed) : null;
  // A receipt has at least one piece, as the server asks (#71).
  const valid = counted >= 1 && counted <= sent;
  const short = valid ? sent - counted : 0;
  return (
    <Fields onSubmit={() => { if (valid) onCount(counted); }}>
      <div className={s.fieldBox}>
        <label className={c.label} htmlFor={`qty-${task.id}`}>{t(`كم وصل؟ (أُرسل ${formatNum(sent)})`, `How many arrived? (${formatNum(sent)} sent)`)}</label>
        <input id={`qty-${task.id}`} name="received_quantity" autoComplete="off" inputMode="numeric" type="number" min="1" max={sent} dir="ltr"
          className={c.field} value={typed} disabled={busy} aria-invalid={typed !== '' && !valid} onChange={(event) => onType(task, field, event.target.value)} />
      </div>
      <Button type="submit" loading={busy} disabled={!valid}>{t('تأكيد الاستلام', 'Confirm receipt')}</Button>
      <p className={s.outcome} data-tone={short > 0 ? 'warning' : undefined} role="status">
        {short > 0 ? t(`ناقص ${countWords('piece', short, 'ar')}: ${consequence}`, `${countWords('piece', short, lang)} short: ${consequence}`) : counted === 0 ? nothing : null}
      </p>
    </Fields>
  );
}

function SettleShortfall({ task, payload, drafts, onType, busy, onAction }) {
  const { t } = useHome();
  const amount = payload.outstanding_amount || '0.00';
  const reason = taskField(drafts, task, 'reason');
  const [pressed, setPressed] = useState(null);
  const send = (outcome, extra) => {
    setPressed(outcome);
    onAction(task, { settlementId: payload.settlement_id, outcome, amount, ...extra });
  };
  return (
    <div className={s.outcomes}>
      <div className={s.outcomeBox}>
        <p>{t('وصل المبلغ لاحقاً إلى الفرع.', 'The money reached the branch later.')}</p>
        <Button variant="outline" loading={busy && pressed === 'received_later'} disabled={busy} onClick={() => send('received_later')}>
          {isolateMoney(t(`تأكيد وصول ${formatMoney(amount)}`, `Confirm ${formatMoney(amount)} arrived`))}
        </Button>
      </div>
      <form className={s.outcomeBox} onSubmit={(event) => { event.preventDefault(); if (reason.trim()) send('not_arriving', { reason: reason.trim() }); }}>
        <label className={c.label} htmlFor={`reason-${task.id}`}>{t('لن يصل، والسبب', 'It will not arrive, because')}</label>
        <div className={s.reasonLine}>
          <input dir="auto" id={`reason-${task.id}`} name="reason" autoComplete="off" type="text" className={c.field} value={reason} disabled={busy}
            placeholder={t('مثال: ثبت النقص بعد المراجعة', 'e.g. The shortage was confirmed')} onChange={(event) => onType(task, 'reason', event.target.value)} />
          <Button type="submit" variant="outline" loading={busy && pressed === 'not_arriving'} disabled={busy || !reason.trim()}>
            {isolateMoney(t(`إتاحة ${formatMoney(amount)} لدفعة جديدة`, `Free ${formatMoney(amount)} for a new payment`))}
          </Button>
        </div>
      </form>
    </div>
  );
}
