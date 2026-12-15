import { ArrowLeft, ChevronLeft, LayoutGrid, MapPin, UserRound } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { contact, label, locationLabel } from './labels.js';
import ProductLine from './ProductLine.jsx';

function StatusPill({ row }) {
  const { t } = useDesk();
  const ready = row.can_ship && row.can_cancel;
  return (
    <span className="od-status vh-status" data-status={ready ? 'ready' : row.status}>
      {ready ? t('جاهز للشحن', 'Ready to ship') : label(t, row.status)}
    </span>
  );
}

function FolioCard({ row, task, admin, active, onSelect }) {
  const { t, date, money, catalog } = useDesk();
  const items = task ? [row] : row.items ?? [];
  const visibleItems = items.slice(0, 2);
  const moreCount = Math.max(0, items.length - visibleItems.length);
  const taskTotal =
    task && catalog.get(row.product_name)?.price != null
      ? row.quantity * catalog.get(row.product_name).price
      : null;

  return (
    <article className="vh-folio-card" data-active={active}>
      <header className="vh-folio-head">
        <div>
          <strong>
            <bdi dir="ltr">{row.order_number}</bdi>
          </strong>
          {!task ? (
            <time>
              <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
            </time>
          ) : null}
        </div>
        <StatusPill row={row} />
      </header>
      <div className="vh-folio-lines">
        {visibleItems.map((item, idx) => (
          <ProductLine key={item.id ?? idx} item={item} />
        ))}
        {moreCount > 0 ? (
          <small className="vh-folio-more">
            {t(`+${moreCount} قطعة إضافية`, `+${moreCount} more item(s)`)}
          </small>
        ) : null}
      </div>
      <footer className="vh-folio-foot">
        <span className="vh-folio-actor">
          {task ? (
            <>
              <MapPin size={13} aria-hidden="true" />
              <bdi>{locationLabel(t, row.source_name)}</bdi>
              <span aria-hidden="true">→</span>
              <bdi>{locationLabel(t, row.destination?.name)}</bdi>
            </>
          ) : (
            <>
              <UserRound size={13} aria-hidden="true" />
              <bdi>{contact(row).name}</bdi>
            </>
          )}
        </span>
        <div className="vh-folio-end">
          {!task ? (
            <strong className="vh-folio-total">
              <bdi dir="ltr">{money(row.amount ?? row.total)}</bdi>
            </strong>
          ) : taskTotal != null ? (
            <strong className="vh-folio-total">
              <bdi dir="ltr">{money(taskTotal)}</bdi>
            </strong>
          ) : null}
          <button type="button" className="vh-open-btn" onClick={() => onSelect(row)}>
            <span>{admin ? t('عرض', 'View') : t('فتح الدوسيه', 'Open dossier')}</span>
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
        </div>
      </footer>
    </article>
  );
}

export default function VariantH({ rows, role, selected, select, close, details }) {
  const { t, money } = useDesk();
  const task = role === 'task';
  const admin = role === 'admin';

  if (selected && !admin) {
    return (
      <div className="vh-dossier-shell" data-task={task}>
        <aside className="vh-index-rail" aria-label={t('فهرس الطلبات', 'Order index')}>
          <button type="button" className="vh-grid-return" onClick={close}>
            <LayoutGrid size={14} aria-hidden="true" />
            <span>{t('عرض البطاقات', 'All folios')}</span>
          </button>
          <nav className="vh-index-list">
            {rows.map((row) => (
              <button
                key={row.id}
                type="button"
                className="vh-index-item"
                aria-current={row.id === selected.id ? 'true' : undefined}
                onClick={() => select(row)}
              >
                <span className="vh-index-top">
                  <span className="vh-dot" data-status={row.can_ship && row.can_cancel ? 'ready' : row.status} />
                  <strong>
                    <bdi dir="ltr">{row.order_number}</bdi>
                  </strong>
                </span>
                <span className="vh-index-sub">
                  <bdi>{task ? row.product_name : contact(row).name}</bdi>
                  {!task ? (
                    <bdi dir="ltr">{money(row.amount ?? row.total)}</bdi>
                  ) : (
                    <span>
                      {row.quantity} {t('قطعة', 'pcs')}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </nav>
        </aside>
        <div className="vh-dossier-main">
          <button type="button" className="vh-mobile-back" onClick={close}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{t('العودة إلى البطاقات', 'Back to folios')}</span>
          </button>
          {details(selected)}
        </div>
      </div>
    );
  }

  return (
    <section className="vh-folio-grid" aria-label={t('بطاقات الطلبات', 'Order folios')}>
      {rows.map((row) => (
        <FolioCard
          key={row.id}
          row={row}
          task={task}
          admin={admin}
          active={selected?.id === row.id}
          onSelect={select}
        />
      ))}
    </section>
  );
}
