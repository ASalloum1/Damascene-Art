import { useState } from 'react';
import { ImageOff, ZoomIn } from 'lucide-react';
import { useDesk } from './deskContext.js';

/** The photo of an order's product: its own, or the one that the product has now. */
export function photoOf(catalog, item) {
  const product = catalog.get(item.product_id ?? item.product_name ?? item.name);
  return item.image ?? item.product_image ?? product?.image ?? product?.images?.[0];
}

export function ProductPhoto({ item }) {
  const { catalog, t, openPhoto } = useDesk();
  const [failed, setFailed] = useState(null);
  const name = item.product_name ?? item.name;
  const src = photoOf(catalog, item);
  if (!src || failed === src)
    return (
      <span className="slip-photo" role="img" aria-label={t('الصورة غير متوفرة', 'Image unavailable')}>
        <ImageOff size={20} aria-hidden="true" />
      </span>
    );
  return (
    <button
      className="slip-photo"
      type="button"
      aria-label={t('تكبير صورة ', 'Enlarge photo of ') + name}
      onClick={(event) => {
        event.stopPropagation();
        openPhoto(src, name);
      }}
    >
      <img src={src} width="64" height="64" loading="lazy" alt={name} onError={() => setFailed(src)} />
      <ZoomIn aria-hidden="true" size={14} />
    </button>
  );
}

export default function ProductLine({ item, children }) {
  const { t, money } = useDesk();
  const name = item.product_name ?? item.name;
  const qty = item.quantity ?? 1;
  const rawPrice = item.line_total ?? item.price;
  const unit = item.unit_price ?? (rawPrice != null && qty > 0 ? Number(rawPrice) / qty : null);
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
              <bdi dir="ltr">
                {qty} × {money(unit)}
              </bdi>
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
