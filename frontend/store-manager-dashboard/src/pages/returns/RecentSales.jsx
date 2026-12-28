import { Undo2 } from 'lucide-react';
import { countWords } from '../../../../shared/countWords.mjs';
import { formatDateTime } from '../../../../shared/reports/reportFormat.js';
import { Resource } from '../../../../shared/staff-orders/Desk.jsx';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import Thumb from '../../../../shared/ui/Thumb.jsx';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './RecentSales.module.css';

const PHOTOS = 3;

function Sold({ items }) {
  const { catalog } = useDesk();
  const photos = items.slice(0, PHOTOS);
  return (
    <span className={styles.sold}>
      <span className={styles.photos} aria-hidden="true">
        {photos.map((item, index) => <Thumb key={index} src={resolveImageUrl(catalog.get(item.product_id)?.image)} />)}
      </span>
      <span className={styles.names}>
        {items.map((item, index) => (
          <span key={index}>
            <bdi>{item.product_name}</bdi>{item.quantity > 1 ? <> <bdi dir="ltr">×{item.quantity}</bdi></> : null}{index < items.length - 1 ? ' · ' : null}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * What the branch sold inside the return window, the newest first. The whole row opens the sale's return.
 *
 * @param {object} resource — the loaded sales with their `refresh`
 * @param {object[]} sales — those that match the typed text
 */
export default function RecentSales({ resource, sales, typed, busy, open }) {
  const { t, english, money } = useDesk();
  return (
    <section className={styles.recent} aria-labelledby="recent-sales">
      <header className={styles.head}>
        <h3 id="recent-sales">{t('مبيعات آخر 3 أيام', 'Sales in the last 3 days')}</h3>
        {resource.data ? <span>{countWords('invoice', sales.length, english ? 'en' : 'ar')}</span> : null}
      </header>
      <Resource loading={resource.isLoading} error={resource.error} retry={resource.refresh}>
        {sales.length ? (
          <ul>
            {sales.map((sale) => {
              const pieces = sale.items.reduce((sum, item) => sum + item.quantity, 0);
              const back = sale.items.reduce((sum, item) => sum + item.returned, 0);
              return (
                <li className={styles.sale} key={sale.id} data-back={back === pieces || undefined}>
                  <span className={styles.number}>
                    <strong><bdi dir="ltr">{sale.sale_number}</bdi></strong>
                    <time dateTime={sale.confirmed_at}><bdi>{formatDateTime(sale.confirmed_at, english, sale.timezone)}</bdi></time>
                  </span>
                  <Sold items={sale.items} />
                  <span className={styles.paid}>
                    <span className="visually-hidden">{t('المدفوع', 'Paid')} </span>
                    <strong><bdi dir="ltr">{money(sale.total)}</bdi></strong>
                    {back ? <small>{back === pieces ? t('أُرجع كله', 'All returned') : t(`أُرجع ${back} من ${pieces}`, `${back} of ${pieces} returned`)}</small> : null}
                  </span>
                  {back === pieces ? (
                    <button type="button" className={styles.look} disabled={busy} aria-label={t('عرض ', 'View ') + sale.sale_number} onClick={() => open(sale)}>{t('عرض', 'View')}</button>
                  ) : (
                    <button type="button" className={styles.open} disabled={busy} aria-label={t('إرجاع من ', 'Return from ') + sale.sale_number} onClick={() => open(sale)}>
                      <Undo2 size={16} strokeWidth={1.75} aria-hidden="true" />{t('إرجاع', 'Return')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.none}>
            {typed.trim() && resource.data?.length
              ? t('لا بيع مطابق في آخر 3 أيام. إن كان ما كتبته رقماً كاملاً فاضغط «بحث».', 'No matching sale in the last 3 days. For a complete number, press Search.')
              : t('لا مبيعات ضمن مهلة الإرجاع.', 'No sales within the return window.')}
          </p>
        )}
      </Resource>
    </section>
  );
}
