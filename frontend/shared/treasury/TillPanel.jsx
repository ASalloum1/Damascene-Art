// One till beside its list, for the three roles: what is in it now, when it was last counted, and every movement of the
// day with the balance after it. The approved parts of the statement (#95, #99) stand under them.
import { useMemo, useState } from 'react';
import { ArrowDownToLine, Undo2 } from 'lucide-react';
import { describeCashCountStatus, formatBusinessDate, formatMoney, formatNum, formatSignedMoney, sortMovementsChronologically, toCents } from '../dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { timeText } from '../staffDateTime.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import { managementMovementMeta } from '../treasuryMovementLabels.mjs';
import { useUnsavedChanges } from '../unsavedChanges.js';
import useNeighbours from '../useNeighbours.js';
import Badge from '../ui/Badge.jsx';
import Button from '../ui/Button.jsx';
import Modal from '../ui/Modal.jsx';
import RecordNav from '../ui/RecordNav.jsx';
import t from '../ui/table.module.css';
import CashCountForm from './CashCountForm.jsx';
import TillBreakdown from './TillBreakdown.jsx';
import { balanceText } from './tillBalance.js';
import s from './TillPanel.module.css';

const BADGE = { neutral: 'default', success: 'success', warning: 'warning', danger: 'danger' };

/**
 * @param {object} site — a site of the dashboard's workbench
 * @param {Array<object>} sites — the tills of the list it was opened from; ‹ and › step through them
 * @param {function} [onSelect] — takes the `store_id` of the next till
 * @param {function} [onSaveCount] — a manager counts the till here
 * @param {function} [onWithdraw], [onReverse] — the admin's actions
 */
export default function TillPanel({ site, sites, lang, theme, businessDate, busy, error, onSelect, onSaveCount, onWithdraw, onReverse, onClose }) {
  const english = lang === 'en';
  const say = (ar, en) => (english ? en : ar);
  const [count, setCount] = useState('');
  const { requestClose } = useUnsavedChanges(count !== '', onClose);
  const list = useMemo(() => sites.map((entry) => ({ id: entry.store_id })), [sites]);
  const place = useNeighbours(list, site.store_id);
  const status = describeCashCountStatus(site, lang);
  const name = <bdi>{storeDisplayName(site, english)}</bdi>;

  // The focus goes back to the button that opened the panel. After ‹ or ›, or a press on a row, it goes to the row's own
  // button, found when it is asked for: the list may have been drawn again since.
  const [opened] = useState(() => ({ id: site.store_id, by: document.activeElement }));
  const giveBack = () => (opened.id === site.store_id && opened.by !== document.body && opened.by?.isConnected
    ? opened.by
    : document.querySelector(`[data-till="${site.store_id}"]`) ?? true);

  return (
    <Modal
      isOpen
      variant="sheet"
      testId="till-panel"
      onClose={requestClose}
      finalFocus={giveBack}
      theme={theme}
      lang={lang}
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={say('إغلاق النافذة المنبثقة', 'Close popup window')}
      title={english ? <>Till: {name}</> : <>خزينة: {name}</>}
      subtitle={say(`حركات يوم ${formatBusinessDate(businessDate)}`, `Movements of ${formatBusinessDate(businessDate)}`)}
      headerEnd={onSelect && sites.length > 1 ? (
        <RecordNav place={place} total={sites.length} onSelect={(next) => onSelect(next.id)}
          previous={say('الخزينة السابقة', 'Previous till')} next={say('الخزينة التالية', 'Next till')} />
      ) : null}
      footer={onWithdraw ? (
        <Button icon={ArrowDownToLine} data-testid="audit-modal-withdraw-btn" disabled={!(toCents(site.treasury?.calculated_balance) > 0)} onClick={() => onWithdraw(site.store_id)}>
          {say('سحب نقد', 'Withdraw cash')}
        </Button>
      ) : null}
    >
      <div className={s.panel} key={site.store_id} data-edited={count !== ''}>
        {error ? <p className={s.wrong} role="alert">{isolateMoney(error)}</p> : null}
        <dl className={s.lead}>
          <div>
            <dt>{say('في الخزينة الآن', 'In the till now')}</dt>
            <dd className={s.now}><bdi dir="ltr" data-testid="till-now">{balanceText(site, lang)}</bdi></dd>
          </div>
          <div>
            <dt>{say('آخر عدّ', 'Last count')} <Badge variant={BADGE[status.tone]} text={isolateMoney(status.pill)} /></dt>
            <dd>{isolateMoney(status.detail)}</dd>
          </div>
        </dl>

        {onSaveCount ? <CashCountForm site={site} value={count} onChange={setCount} lang={lang} isEn={english} busy={busy} onSave={onSaveCount} /> : null}

        <Movements site={site} english={english} say={say} onReverse={onReverse} />

        <section className={s.part}>
          <h3>{say('كيف حُسب الرصيد', 'How the balance was calculated')}</h3>
          <TillBreakdown site={site} lang={lang} />
        </section>
      </div>
    </Modal>
  );
}

/** Oldest first, from the balance that opened the day to the one that is there now (#95). */
function Movements({ site, english, say, onReverse }) {
  const movements = useMemo(() => sortMovementsChronologically(site.movements || []), [site.movements]);
  const management = useMemo(
    () => new Map((site.treasury?.management_movements || []).map((movement) => [movement.id, movement])),
    [site.treasury?.management_movements],
  );
  return (
    <section className={s.part}>
      <h3>{say(`حركات اليوم (${formatNum(movements.length)})`, `Movements today (${formatNum(movements.length)})`)}</h3>
      <div className={t.card}>
        <table className={`${t.table} ${s.movements}`} data-testid="cash-movements-list">
          <thead>
            <tr>
              <th scope="col">{say('الوقت', 'Time')}</th>
              <th scope="col">{say('الحركة', 'Movement')}</th>
              <th scope="col" className={t.end}>{say('المبلغ', 'Amount')}</th>
              <th scope="col" className={t.end}>{say('الرصيد بعدها', 'Balance after')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td />
              <th scope="row">{say('رصيد أول اليوم', 'Opening balance')}</th>
              <td />
              <td className={t.end}><bdi dir="ltr">{formatMoney(site.treasury?.opening_balance)}</bdi></td>
            </tr>
            {movements.map((movement) => (
              <Movement key={movement.id} movement={movement} operation={management.get(`${movement.type}-${movement.source_id}`)}
                english={english} say={say} onReverse={onReverse && ((operation) => onReverse(operation, site))} />
            ))}
            {movements.length ? null : (
              <tr><td /><td colSpan="3" className={s.none}>{say('لا حركات نقدية اليوم.', 'No cash movements today.')}</td></tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <th scope="row" colSpan="2">{say('في الخزينة الآن', 'In the till now')}</th>
              <td className={t.end}><bdi dir="ltr">{balanceText(site, english ? 'en' : 'ar')}</bdi></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function Movement({ movement, operation, english, say, onReverse }) {
  const meta = managementMovementMeta(movement.type);
  const kind = meta ? (english ? meta.en : meta.ar) : (english ? movement.description_en : movement.description_ar);
  const by = operation?.recorded_by ?? movement.recorded_by;
  // An operation of the management can be reversed once, and the reversal itself never.
  const canReverse = onReverse && operation?.movement_id && !operation.reversed_by && operation.type !== 'movement_reversal';
  return (
    <tr data-testid="cash-movement-item">
      <td><time dateTime={movement.posted_at}>{timeText(movement.time, english)}</time></td>
      <th scope="row">
        <span className={s.kind}>
          <bdi>{kind}</bdi>
          {operation?.reversed_by ? <Badge text={<>{say('معكوسة', 'Reversed')} · <bdi dir="ltr">{operation.reversed_by}</bdi></>} /> : null}
        </span>
        {movement.detail ? <span className={s.note} dir="auto">{movement.detail}</span> : null}
        {operation?.note ? <span className={s.note} dir="auto">{operation.note}</span> : null}
        <small><time className={s.timeHere} dateTime={movement.posted_at}>{timeText(movement.time, english)} · </time><bdi dir="ltr">{movement.reference}</bdi>{by ? <> · <bdi>{by}</bdi></> : null}</small>
        {canReverse ? (
          <Button size="sm" variant="outline" icon={Undo2} className={s.reverse} data-testid={`reverse-movement-${operation.reference}`} onClick={() => onReverse(operation)}>
            {say('عكس حركة', 'Reverse')}
          </Button>
        ) : null}
      </th>
      <td className={t.end}><bdi dir="ltr" className={movement.direction === 'incoming' ? s.in : s.out}>{formatSignedMoney(movement.signed_amount)}</bdi></td>
      <td className={t.end}><bdi dir="ltr">{movement.balance_after == null ? '—' : formatMoney(movement.balance_after)}</bdi></td>
    </tr>
  );
}
