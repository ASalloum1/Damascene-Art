import { useState } from 'react';
import { ImageOff, ZoomIn } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { Dialog } from './Desk.jsx';

export function ProductPhoto({ item }) {
  const { catalog, t } = useDesk();
  const [large, setLarge] = useState(false);
  const [failed, setFailed] = useState(null);
  const name = item.product_name ?? item.name;
  const product = catalog.get(item.product_id ?? name);
  const src = item.image ?? item.product_image ?? product?.image ?? product?.images?.[0];
  if (!src || failed === src)
    return (
      <span className="slip-photo" role="img" aria-label={t('الصورة غير متوفرة', 'Image unavailable')}>
        <ImageOff size={20} aria-hidden="true" />
      </span>
    );
  return (
    <>
      <button
        className="slip-photo"
        type="button"
        aria-label={t('تكبير صورة ', 'Enlarge photo of ') + name}
        onClick={(event) => {
          event.stopPropagation();
          setLarge(true);
        }}
      >
        <img src={src} width="88" height="88" loading="lazy" alt={name} onError={() => setFailed(src)} />
        <ZoomIn aria-hidden="true" size={18} />
      </button>
      {large && (
        <Dialog title={name} close={() => setLarge(false)}>
          <img className="slip-full" width="720" height="720" src={src} alt={name} />
        </Dialog>
      )}
    </>
  );
}

export default function ProductLine({ item, children }) {
  const { catalog, t, money } = useDesk();
  const name = item.product_name ?? item.name;
  const product = catalog.get(item.product_id ?? name);
  const qty = item.quantity ?? 1;
  const unit = item.unit_price ?? product?.price;
  const price = item.line_total ?? item.price ?? (unit != null ? qty * unit : null);
  return (
    <div className="slip-product">
      <ProductPhoto item={item} />
      <div>
        <strong>
          <bdi>{name}</bdi>
        </strong>
        {children ?? (
          <small>
            {t('الكمية', 'Quantity')} {qty}
            {qty > 1 && price != null && (
              <>
                {' '}
                × <bdi dir="ltr">{money(price / qty)}</bdi>
              </>
            )}
          </small>
        )}
      </div>
      <strong>
        <bdi dir="ltr">{price != null ? money(price) : '—'}</bdi>
      </strong>
    </div>
  );
}
