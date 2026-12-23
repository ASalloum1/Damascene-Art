import { useState } from 'react';
import { ArrowLeft, ArrowRight, CircleCheck, Package } from 'lucide-react';
import { productCode } from './productCode.mjs';
import { storeDisplayName } from './storeDisplayName.mjs';
import { isLineOpen, lineStatusLabel, qtyText, requestDateText, requestStatusLabel } from './productRequestLabels.js';
import styles from './restockLine.module.css';

const STATUS_CLASS = {
  fulfilled: styles.statusSuccess,
  awaiting_purchase: styles.statusPurple,
  closed: styles.statusNeutral,
};

export function lineStatusClass(status) {
  return `${styles.statusPill} ${STATUS_CLASS[status] || styles.statusWarning}`;
}

function LineImage({ src, alt }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className={styles.imagePlaceholder} aria-hidden="true"><Package size={22} /></span>;
  return <img src={src} alt={alt} width={56} height={56} loading="lazy" onError={() => setFailed(true)} />;
}

/** One restock line of the approved #86 request dialog; `children` holds the reviewer actions. */
export default function RestockLineSummary({ line, english, imageSrc, children }) {
  const name = line.product?.name || (english ? 'Product card' : 'بطاقة منتج');
  const references = (line.allocations ?? []).map((allocation) => allocation.transfer.reference);
  const metric = (label, value) => <span className={styles.restockMetric}>{label}: <strong>{value}</strong></span>;

  return (
    <div className={styles.restockLine} role="group" aria-label={english ? `Restock line: ${name}` : `بند التعبئة: ${name}`}>
      <div className={styles.restockLineHead}>
        <div className={styles.restockProduct}>
          <LineImage src={imageSrc} alt={name} />
          <div>
            <strong><bdi>{name}</bdi></strong>
            {line.product?.id ? <div className={styles.productSku}><bdi dir="ltr">{productCode(line.product.id)}</bdi></div> : null}
          </div>
        </div>
        <span className={lineStatusClass(line.status)}>{lineStatusLabel(line, english)}</span>
      </div>

      <div className={styles.restockMetrics}>
        {metric(english ? 'Requested' : 'المطلوب', line.quantity == null
          ? (english ? 'No qty (Manager decides)' : 'بلا كمية (تقدير المدير)')
          : qtyText(line.quantity, english))}
        {line.transferred_quantity > 0 ? metric(english ? 'Transferred' : 'المحوّل', qtyText(line.transferred_quantity, english)) : null}
        {line.received_quantity > 0 ? metric(english ? 'Received' : 'المستلم فعلياً', qtyText(line.received_quantity, english)) : null}
        {line.remaining_quantity > 0 && isLineOpen(line) ? metric(english ? 'Remaining' : 'المتبقي', qtyText(line.remaining_quantity, english)) : null}
        {line.closed_quantity > 0 ? metric(english ? 'Closed unmet' : 'المتبقي المغلق', qtyText(line.closed_quantity, english)) : null}
        {references.length > 0 ? <span className={styles.restockMetric}>{english ? 'Transfers:' : 'تحويلات:'} <bdi dir="ltr">{references.join(', ')}</bdi></span> : null}
      </div>

      {line.close_reason ? <p className={styles.closeReasonNote}>{english ? 'Close reason' : 'سبب الإغلاق'}: <strong><bdi>{line.close_reason}</bdi></strong></p> : null}

      {children}
    </div>
  );
}

/** Requester, date, and open/closed state at the top of the approved restock dialog. */
export function RestockRequestHead({ request, english }) {
  return (
    <div className={styles.restockModalHead}>
      <p className={styles.restockModalMeta}>
        {english ? 'Requested by' : 'جهة الطلب'}: <strong><bdi>{storeDisplayName(request.store, english)}</bdi></strong> · {requestDateText(request, english)}
      </p>
      <span className={styles.statusPill}>{requestStatusLabel(request, english)}</span>
    </div>
  );
}

export function RestockRequestFooter({ english, onBack }) {
  const BackArrow = english ? ArrowLeft : ArrowRight;
  return (
    <div className={styles.footer} dir={english ? 'ltr' : 'rtl'}>
      <span className={styles.footerHint}>
        <CircleCheck size={18} aria-hidden="true" />
        {english ? 'Every line action updates immediately in My Requests and Transfers.' : 'كل تعديل على بنود التعبئة يُحفظ فوراً ويظهر للفرع والتحويلات.'}
      </span>
      <button type="button" className={styles.primary} onClick={onBack}>
        <BackArrow size={16} aria-hidden="true" />
        {english ? 'Back to Requests' : 'العودة إلى الطلبات'}
      </button>
    </div>
  );
}
