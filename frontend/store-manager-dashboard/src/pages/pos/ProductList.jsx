import { Plus } from 'lucide-react';
import { countWords } from '../../../../shared/countWords.mjs';
import { productCategoryNames } from '../../../../shared/displayCategoryName.mjs';
import Thumb from '../../../../shared/ui/Thumb.jsx';
import { formatCurrency } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './ProductList.module.css';

const ROW = 'button:not(:disabled)';

/** The arrows walk the products, and the way back up from the first one leads to the search. */
function walk(event, onLeave) {
  const rows = [...event.currentTarget.querySelectorAll(ROW)];
  const at = rows.indexOf(event.target);
  if (event.key === 'Escape' || (event.key === 'ArrowUp' && at === 0)) {
    event.preventDefault();
    onLeave();
    return;
  }
  const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  rows[next]?.focus();
}

/**
 * The products for sale. The whole row adds its product: the button's surface covers it.
 *
 * @param {Map<number, number>} inInvoice — how many pieces of a product the invoice holds
 * @param {(product: object, event: MouseEvent) => void} onAdd
 * @param {() => void} onLeave — the keyboard goes back to the search
 */
export default function ProductList({ products, inInvoice, ready, onAdd, onLeave, english, list }) {
  return (
    <ul ref={list} className={styles.list} aria-label={english ? 'Product search results' : 'نتائج البحث عن المنتجات'} onKeyDown={(event) => walk(event, onLeave)}>
      {products.map((product) => {
        const taken = inInvoice.get(product.id) ?? 0;
        const gone = product.available_quantity < 1;
        const all = !gone && taken >= product.available_quantity;
        return (
          <li className={styles.row} key={product.id} data-off={gone || all}>
            <Thumb src={resolveImageUrl(product.image)} />
            <div className={styles.words}>
              <strong><bdi>{product.name}</bdi></strong>
              <span>
                {product.category ? <><bdi>{english ? productCategoryNames(product).categoryNameEn : product.category}</bdi> · </> : null}
                <span>{gone ? (english ? 'Out of stock' : 'غير متوفر الآن') : english ? `Available ${product.available_quantity}` : `المتاح في الفرع ${product.available_quantity}`}</span>
                {product.qr_code ? <> · <bdi dir="ltr">{product.qr_code}</bdi></> : null}
              </span>
            </div>
            {taken ? <span className={styles.taken}>{all
              ? (english ? 'All in the invoice' : 'كلها في الفاتورة')
              : (english ? `${countWords('piece', taken, 'en')} in the invoice` : `${countWords('piece', taken, 'ar')} في الفاتورة`)}</span> : null}
            <strong className={styles.price}><bdi dir="ltr">{formatCurrency(product.price)}</bdi></strong>
            <button type="button" className={styles.add} aria-label={english ? `Add ${product.name}` : `إضافة ${product.name}`}
              onClick={(event) => onAdd(product, event)} disabled={!ready || gone || all}>
              <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
