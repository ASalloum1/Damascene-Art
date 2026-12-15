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
        <img src={src} width="52" height="52" loading="lazy" alt={name} onError={() => setFailed(src)} />
        <ZoomIn aria-hidden="true" size={14} />
      </button>
      {large && (
        <Dialog title={name} className="od-dialog-photo" close={() => setLarge(false)}>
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
  const rawPrice = item.line_total ?? item.price;
  const unit = item.unit_price ?? (rawPrice != null && qty > 0 ? Number(rawPrice) / qty : product?.price);
  const price = rawPrice ?? (unit != null ? qty * unit : null);
  return (
    <div className="slip-product">
      <ProductPhoto item={item} />
      <div className="slip-product-meta">
        <strong>
          <bdi>{name}</bdi>
        </strong>
        {children ?? (
          <small>
            {unit != null ? (
              <>
                {qty} × <bdi dir="ltr">{money(unit)}</bdi>
              </>
            ) : (
              <>
                {t('الكمية', 'Quantity')} {qty}
              </>
            )}
          </small>
        )}
      </div>
      <strong className="slip-product-total">
        <bdi dir="ltr">{price != null ? money(price) : '—'}</bdi>
      </strong>
    </div>
  );
}
