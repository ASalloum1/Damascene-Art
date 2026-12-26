import { Pencil, Power } from 'lucide-react';
import { centsText } from '../../../../../shared/home/homeModel.mjs';
import { pressedRow } from '../../../../../shared/pressedRow.mjs';
import Change from '../../../../../shared/reports/Change.jsx';
import { earlierLabel, earlierName, moneyOf } from '../../../../../shared/reports/overviewModel.mjs';
import { storeDisplayName } from '../../../../../shared/storeDisplayName.mjs';
import Badge from '../../../../../shared/ui/Badge.jsx';
import c from '../../../../../shared/ui/controls.module.css';
import Hint from '../../../../../shared/ui/Hint.jsx';
import Switch from '../../../../../shared/ui/Switch.jsx';
import t from '../../../../../shared/ui/table.module.css';
import { toLatinNum } from '../../../utils/formatters.js';
import s from './Branches.module.css';

/** The month's net sales of a branch, or why there is none to show. */
export function MonthSales({ row, tx }) {
  if (row.sold === null) return <span className={s.none}>—</span>;
  return row.sold ? <bdi dir="ltr">{moneyOf(row.month.net_amount)}</bdi> : <span className={s.none}>{tx('لا مبيعات بعد', 'No sales yet')}</span>;
}

const onlineSwitchName = (store, english) => (english ? `Sell the products of ${storeDisplayName(store, true)} online` : `بيع منتجات ${store.name} أونلاين`);

/**
 * How each branch is doing and who runs it, one row each (#404).
 *
 * @param {Array} rows — from `branchRows`
 * @param {object|null} before — the earlier period that the change stands beside
 * @param {boolean} locked — a status is being saved, or the list is read again
 * @param {string} busyKey — the online switch that is being saved
 */
export default function BranchTable({ rows, before, english, openId, locked, busyKey, onOpen, onEdit, onPower, onToggleOnline }) {
  const tx = (ar, en) => (english ? en : ar);
  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={`${t.table} ${t.sticky} ${t.opens} ${s.table}`} aria-label={tx('المتاجر', 'Stores')} aria-busy={locked || undefined}>
          <thead>
            <tr>
              <th scope="col">{tx('المتجر', 'Store')}</th>
              <th scope="col">{tx('المدير', 'Manager')}</th>
              <th scope="col">{tx('الحالة', 'Status')}</th>
              <th scope="col" className={t.end}>
                <span className={s.head}>{tx('مبيعات الشهر', 'Sales this month')} <Hint label={tx('كيف تُحسب مبيعات الشهر', 'How the sales of the month are counted')}>
                  {tx('صافي ما باعه الفرع في متجره من أول الشهر حتى الآن، بعد طرح مرتجعاته. مبيعات الأونلاين تُحسب للمتجر الإلكتروني.', 'What the branch sold in its shop since the first of the month, less its returns. Online sales belong to the online store.')}
                </Hint></span>
              </th>
              <th scope="col">{before ? <span title={earlierName(before, english)}>{tx(`عن ${earlierLabel(before, false)}`, `Against ${earlierLabel(before, true)}`)}</span> : tx('التغيّر', 'Change')}</th>
              <th scope="col" className={t.end}>{tx('في الخزينة', 'In the till')}</th>
              <th scope="col" className={t.end}>
                <span className={s.head}>{tx('طلبات للتجهيز', 'Orders to prepare')} <Hint label={tx('ما هي طلبات التجهيز', 'What orders to prepare are')}>
                  {tx('طلبات أونلاين لم يسلّم الفرع قطعها للنقل بعد.', 'Online orders whose pieces the branch has not handed over yet.')}
                </Hint></span>
              </th>
              <th scope="col" className={t.end}>{tx('المنتجات', 'Products')}</th>
              <th scope="col">
                <span className={s.head}>{tx('يبيع أونلاين', 'Sells online')} <Hint label={tx('ما الذي يغيّره هذا المفتاح', 'What this switch changes')}>
                  {tx('إيقافه يُخفي كل منتجات الفرع أونلاين، ويحافظ على إعدادات كل منتج.', 'Turning it off hides all products of the branch online and keeps the settings of each product.')}
                </Hint></span>
              </th>
              <th scope="col"><span className="visually-hidden">{tx('الإجراءات', 'Actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const { store, month, day, source } = row;
              const active = store.status === 'active';
              const waiting = store.orders_to_prepare_count ?? 0;
              const power = active ? tx('تعطيل المتجر', 'Disable store') : tx('تفعيل المتجر', 'Enable store');
              return (
                <tr key={store.id} data-off={!active || undefined} data-selected={openId === store.id || undefined} onClick={(event) => { if (pressedRow(event)) onOpen(store.id); }}>
                  <th scope="row">
                    <button type="button" className={t.open} data-branch={store.id} aria-haspopup="dialog" onClick={() => onOpen(store.id)}><bdi>{store.name}</bdi></button>
                    {store.has_location ? null : <small className={s.missing}>{tx('بلا موقع', 'No location')}</small>}
                  </th>
                  <td data-name={tx('المدير', 'Manager')}>{store.manager ? <bdi>{store.manager.name}</bdi> : <span className={s.missing}>{tx('بلا مدير', 'No manager')}</span>}</td>
                  <td><Badge text={active ? tx('نشط', 'Active') : tx('معطّل', 'Disabled')} variant={active ? 'success' : 'danger'} /></td>
                  <td className={t.end} data-name={tx('مبيعات الشهر', 'Sales this month')} data-lead="true"><MonthSales row={row} tx={tx} /></td>
                  <td data-name={before ? tx(`عن ${earlierLabel(before, false)}`, `Against ${earlierLabel(before, true)}`) : tx('التغيّر', 'Change')}><Change change={month?.change} english={english} /></td>
                  <td className={t.end} data-name={tx('في الخزينة', 'In the till')}><bdi dir="ltr">{centsText(day?.till ?? null)}</bdi></td>
                  <td className={t.end} data-name={tx('طلبات للتجهيز', 'Orders to prepare')} data-waits={waiting > 0 || undefined}>{toLatinNum(waiting)}</td>
                  <td className={t.end} data-name={tx('المنتجات', 'Products')}>{toLatinNum(store.products_count ?? 0)}</td>
                  <td data-name={tx('يبيع أونلاين', 'Sells online')}>
                    {source ? (
                      <Switch checked={source.enabled} busy={busyKey === `source-${store.id}`} disabled={locked || Boolean(busyKey)} name={onlineSwitchName(store, english)}
                        title={source.enabled ? tx('يبيع أونلاين', 'Sells online') : tx('لا يبيع أونلاين', 'Does not sell online')} onChange={() => onToggleOnline(source)} />
                    ) : <span className={s.none}>—</span>}
                  </td>
                  <td className={t.edge}>
                    <span className={t.actions}>
                      <button type="button" className={c.icon} aria-label={tx(`تعديل بيانات متجر ${store.name}`, `Edit store ${store.name}`)} title={tx('تعديل البيانات', 'Edit details')} aria-haspopup="dialog" disabled={locked} onClick={() => onEdit(store)}>
                        <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button type="button" className={`${c.icon} ${s.power}`} data-status={store.status} aria-label={`${power} ${store.name}`} title={power} aria-haspopup="dialog" disabled={locked} onClick={() => onPower(store)}>
                        <Power size={18} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
