import { Minus, Plus, Trash2 } from 'lucide-react';
import Thumb from '../../../../shared/ui/Thumb.jsx';
import { formatCurrency } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { lineSubtotal } from '../../utils/posTotals.mjs';
import styles from './InvoiceLines.module.css';

function Quantity({ disabled, line, onChange, english }) {
  const { product, quantity } = line;
  return (
    <div className={styles.quantity} role="group" aria-label={english ? `Quantity of ${product.name}` : `كمية ${product.name}`}>
      <button type="button" aria-label={english ? `Decrease ${product.name} quantity` : `إنقاص كمية ${product.name}`}
        onClick={() => onChange(quantity - 1)} disabled={disabled || product.unavailable || quantity <= 1}>
        <Minus size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <span aria-live="polite">{quantity}</span>
      <button type="button" aria-label={english ? `Increase ${product.name} quantity` : `زيادة كمية ${product.name}`}
        onClick={() => onChange(quantity + 1)} disabled={disabled || quantity >= product.available_quantity}>
        <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * The lines of the open invoice.
 *
 * @param {number|null} highlighted — the product whose line just changed
 * @param {(productId: number, quantity: number) => void} onQuantity
 * @param {(productId: number) => void} onRemove
 */
export default function InvoiceLines({ disabled, lines, highlighted, onQuantity, onRemove, english }) {
  return (
    <ul className={styles.lines} aria-label={english ? 'Products in invoice' : 'المنتجات المضافة للفاتورة'}>
      {lines.map((line) => {
        const { product, quantity } = line;
        return (
          <li className={styles.line} key={product.id} data-line={product.id} data-changed={highlighted === product.id} data-gone={product.unavailable || undefined}>
            <Thumb src={resolveImageUrl(product.image)} />
            <div className={styles.words}>
              <strong><bdi>{product.name}</bdi></strong>
              <span>
                {product.unavailable ? (english ? 'Remove this item to continue' : 'احذف هذا المنتج للمتابعة') : <bdi dir="ltr">{quantity} × {formatCurrency(product.price)}</bdi>}
                {product.qr_code ? <> · <bdi dir="ltr">{product.qr_code}</bdi></> : null}
              </span>
            </div>
            <Quantity disabled={disabled} line={line} english={english} onChange={(next) => onQuantity(product.id, next)} />
            <strong className={styles.total}>{product.unavailable ? '—' : <bdi dir="ltr">{formatCurrency(lineSubtotal(line))}</bdi>}</strong>
            <button type="button" disabled={disabled} className={styles.remove} aria-label={english ? `Remove ${product.name} from invoice` : `حذف ${product.name} من الفاتورة`} onClick={() => onRemove(product.id)}>
              <Trash2 size={17} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
