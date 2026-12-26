import { useEffect, useRef, useState } from 'react';
import { NotebookPen, PackageCheck, ShieldAlert } from 'lucide-react';
import { ProductPhoto } from '../../../../shared/staff-orders/ProductLine.jsx';
import { focusWasLost } from '../../../../shared/focusWasLost.js';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import Hint from '../../../../shared/ui/Hint.jsx';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import styles from './register.module.css';

function Damaged({ item, reasons, note, onNote, saving, busy, onRepair }) {
  const { t, english, date, money } = useDesk();
  const [noting, setNoting] = useState(false);
  const unknown = t('غير معروف', 'Unknown');
  const place = (store) => (store?.name ? <bdi>{storeDisplayName(store, english)}</bdi> : unknown);
  const waiting = item.status === 'damaged';
  const noteId = `repair-${item.id}`;
  return (
    <li className={styles.row}>
      <ProductPhoto item={item} />
      <div className={styles.words}>
        <strong><bdi>{item.product_name ?? item.name}</bdi></strong>
        <span>
          {reasons[item.classification_reason] ?? t('سبب غير محدد', 'Unspecified')}
          {item.created_at ? <> · <bdi dir="ltr">{date(item.created_at)}</bdi></> : null}
          {item.unit_amount != null ? <> · <bdi dir="ltr">{money(item.unit_amount)}</bdi></> : null}
        </span>
        {item.note ? <p dir="auto">{item.note}</p> : null}
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>{t('صنّفها', 'Classified by')}</dt>
          <dd>{item.classified_by?.name ? <bdi>{item.classified_by.name}</bdi> : unknown}<small>{place(item.classified_store)}</small></dd>
        </div>
        {waiting ? (
          <div><dt>{t('الموقع الحالي', 'Current location')}</dt><dd>{place(item.current_store)}</dd></div>
        ) : (
          <div>
            <dt>{t('استلمها بعد الإصلاح', 'Received after repair by')}</dt>
            <dd>
              {item.repair_received_by?.name ? <bdi>{item.repair_received_by.name}</bdi> : unknown}
              <small>{place(item.repair_received_store ?? item.current_store)} · <bdi dir="ltr">{date(item.released_to_stock_at)}</bdi></small>
            </dd>
          </div>
        )}
      </dl>
      {waiting ? (
        <form className={styles.repair} onSubmit={(event) => { event.preventDefault(); if (!busy) onRepair(item); }}>
          {noting ? (
            <input className={styles.noteField} id={noteId} name={noteId} dir="auto" autoComplete="off" maxLength={1000} autoFocus value={note} onChange={(event) => onNote(event.target.value)}
              aria-label={t('ملاحظة فحص الإصلاح', 'Repair inspection note')} placeholder={t('ملاحظة اختيارية بعد الإصلاح…', 'Optional note after repair…')} />
          ) : (
            <button type="button" className={styles.note} disabled={busy} onClick={() => setNoting(true)}
              aria-label={`${t('إضافة ملاحظة على إصلاح', 'Add a repair note for')} ${item.product_name ?? item.name}`} title={t('إضافة ملاحظة', 'Add a note')}>
              <NotebookPen size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          <Button type="submit" variant="outline" loading={saving} disabled={busy}>{t('استلام بعد الإصلاح', 'Receive after repair')}</Button>
        </form>
      ) : null}
    </li>
  );
}

/**
 * Damaged pieces of every branch: those that wait for their repair here, those that wait in other branches, then those
 * that went back to sale.
 *
 * @param {number} storeId — the branch of who looks. A piece of another branch can come back here too (ADR 0011).
 */
export default function DamageRegister({ items, storeId, reasons, notes, onNote, savingKey, onRepair, onRecord }) {
  const { t } = useDesk();
  const heading = useRef(null);
  const here = (item) => String(item.current_store?.id) === String(storeId);
  const waiting = items.filter((item) => item.status === 'damaged');
  const groups = [
    [t('بانتظار الإصلاح والفحص', 'Awaiting repair and inspection'), waiting.filter(here)],
    [t('بانتظار الإصلاح في مواقع أخرى', 'Awaiting repair at other locations'), waiting.filter((item) => !here(item))],
    [t('عادت إلى المخزون السليم', 'Restocked'), items.filter((item) => item.status !== 'damaged')],
  ];
  // A piece that was received leaves its group with the button that was pressed.
  const count = waiting.length;
  const known = useRef(count);
  useEffect(() => {
    if (known.current !== count && focusWasLost()) heading.current?.focus();
    known.current = count;
  }, [count]);
  return (
    <section className={styles.card} aria-labelledby="damaged-inventory-heading">
      <header className={styles.head}>
        <h3 id="damaged-inventory-heading" ref={heading} tabIndex={-1}>{t('سجل التالف المشترك', 'Shared damage register')}</h3>
        <Hint label={t('شرح سجل التالف', 'About the damage register')}>
          <p>{t('تظهر هوية من صنّف القطعة والفرع الحالي: لا تدخل القطع التالفة في المخزون المتاح للبيع.', 'See who classified each piece and its current location: damaged goods stay out of available stock.')}</p>
        </Hint>
        <Button icon={ShieldAlert} onClick={onRecord}>{t('تسجيل قطعة تالفة', 'Record damaged product')}</Button>
      </header>
      {items.length ? groups.map(([title, group]) => group.length ? (
        <div className={styles.group} key={title}>
          <h4>{title} <span>{group.length}</span></h4>
          <ul className={styles.rows}>
            {group.map((item) => (
              <Damaged key={item.id} item={item} reasons={reasons} note={notes[item.id] ?? ''} onNote={(note) => onNote(item.id, note)}
                saving={savingKey === `repair-${item.id}`} busy={savingKey !== ''} onRepair={onRepair} />
            ))}
          </ul>
        </div>
      ) : null) : (
        <EmptyState icon={PackageCheck} title={t('لا توجد قطع تالفة مسجلة', 'No damaged pieces')}
          description={t('ستظهر هنا القطع المصنفة داخل أي فرع أو المستلمة كتالف من طلب مرتجع.', 'Damaged goods from branches and returns will appear here.')} />
      )}
    </section>
  );
}
