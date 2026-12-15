import { ChevronLeft, ClipboardList, ArrowLeft, PackageCheck, UserRound, Truck } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { contact, label, locationLabel } from './labels.js';
import ProductLine, { ProductPhoto } from './ProductLine.jsx';

function Status({ row }) {
  const { t } = useDesk();
  return (
    <span className="od-status" data-status={row.status}>
      {row.can_ship && row.can_cancel ? t('جاهز للشحن', 'Ready to ship') : label(t, row.status)}
    </span>
  );
}

function Summary({ row, select }) {
  const { t, money } = useDesk();
  return (
    <section className="dispatch-preview">
      <header className="od-line">
        <h2>
          <bdi dir="ltr">{row.order_number}</bdi>
        </h2>
        <Status row={row} />
      </header>
      <div className="od-actions">
        <UserRound size={18} aria-hidden="true" />
        <bdi>{contact(row).name}</bdi>
      </div>
      {row.items.map((item, i) => (
        <ProductLine item={item} key={i} />
      ))}
      <div className="od-line">
        <strong>{t('الإجمالي', 'Total')}</strong>
        <strong>
          <bdi dir="ltr">{money(row.amount)}</bdi>
        </strong>
      </div>
      <button className="dispatch-open" onClick={() => select(row)}>
        <ClipboardList size={18} aria-hidden="true" />
        {t('تفاصيل الطلب', 'Order details')}
      </button>
    </section>
  );
}

function Back({ close }) {
  const { t } = useDesk();
  return (
    <button className="dispatch-back" onClick={close}>
      <ArrowLeft size={18} aria-hidden="true" />
      {t('العودة إلى القائمة', 'Back to list')}
    </button>
  );
}

// D keeps a work queue beside the active order. On a phone the two panes are sequential.
export function Queue({ rows, role, selected, select, close, details }) {
  const { t, date, money, catalog } = useDesk();
  const task = role === 'task',
    admin = role === 'admin';
  const active = selected ?? rows[0];
  return (
    <div className="dispatch-desk" data-open={Boolean(selected && !admin)}>
      <nav className="dispatch-queue" aria-label={t('قائمة الطلبات', 'Order queue')}>
        {rows.map((row) => (
          <div key={row.id} className="queue-entry" data-current={row === active}>
            {task && <ProductPhoto item={row} />}
            <button className="queue-select" aria-current={row === active} onClick={() => select(row)}>
              <span className="queue-top">
                <bdi dir="ltr">{row.order_number}</bdi>
                <span className="queue-top-end">
                  {!task && (
                    <time>
                      <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
                    </time>
                  )}
                  <ChevronLeft size={14} aria-hidden="true" />
                </span>
              </span>
              <strong>
                <bdi>{task ? row.product_name : contact(row).name}</bdi>
                {task && catalog.get(row.product_name)?.price != null ? (
                  <bdi dir="ltr">{money(row.quantity * catalog.get(row.product_name).price)}</bdi>
                ) : !task ? (
                  <bdi dir="ltr">{money(row.amount)}</bdi>
                ) : null}
              </strong>
              <span className="queue-foot">
                <Status row={row} />
                {task ? (
                  <small>
                    <bdi>
                      {row.quantity} {t('قطعة', 'pcs')}
                    </bdi>
                  </small>
                ) : null}
              </span>
            </button>
          </div>
        ))}
      </nav>
      <div className="dispatch-sheet">
        {!admin && <Back close={close} />}
        {admin ? <Summary row={active} select={select} /> : details(active)}
      </div>
    </div>
  );
}

// E exposes the pick list before opening an order, including multi-line orders.
export function Manifest({ rows, role, select, selected, close, details }) {
  const { t, date, money } = useDesk();
  const task = role === 'task';
  if (selected && role !== 'admin')
    return (
      <div className="dispatch-single">
        <Back close={close} />
        {details(selected)}
      </div>
    );
  return (
    <section className="manifest" aria-label={t('فواتير الطلبات', 'Order slips')}>
      {rows.map((row) => (
        <article key={row.id}>
          <header>
            <div className="od-line">
              <strong>
                <bdi dir="ltr">{row.order_number}</bdi>
              </strong>
              <Status row={row} />
            </div>
            <div className="od-line">
              <span className="od-actions">
                {task ? <Truck size={16} aria-hidden="true" /> : <UserRound size={16} aria-hidden="true" />}
                <bdi>{task ? locationLabel(t, row.source_name) : contact(row).name}</bdi>
              </span>
              {!task && (
                <time>
                  <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
                </time>
              )}
            </div>
          </header>
          <div className="manifest-lines">
            {(task ? [row] : row.items).map((item, i) => (
              <ProductLine item={item} key={i} />
            ))}
          </div>
          <footer className="od-line">
            {task ? (
              <span>
                <PackageCheck aria-hidden="true" size={18} />
                {locationLabel(t, row.destination.name)}
              </span>
            ) : (
              <span>
                {t('الإجمالي', 'Total')}{' '}
                <strong>
                  <bdi dir="ltr">{money(row.amount)}</bdi>
                </strong>
              </span>
            )}
            <button className="dispatch-open" onClick={() => select(row)}>
              {task ? t('فتح المهمة', 'Open task') : t('فتح الطلب', 'Open order')}
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
          </footer>
        </article>
      ))}
    </section>
  );
}
