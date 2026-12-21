// The approved #86 product details window for the stores manager: every location's stock, per-store and
// product-wide online visibility (#59 comment 7133954258) and the card's actions, the same from the catalog and
// the inventory tab. The photo block is the read-only #98 gallery viewer over the card's saved gallery.
import { useState } from 'react';
import { QrCode } from 'lucide-react';
import { QrSingleDialog } from '../../../../shared/ProductQrLabels.jsx';
import { labelUi } from './AdminQrLabels.jsx';
import ProductDetailsDialog from '../../../../shared/ProductDetailsDialog.jsx';
import VisibilitySwitch from '../../../../shared/VisibilitySwitch.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { list as listProductImages } from '../../api/productImagesApi.js';
import { useProductGallery } from '../../../../shared/useProductGallery.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { sourceName } from './adminOnlineVisibility.js';

const loadGallery = (productId, signal) => listProductImages(productId, { signal });

/**
 * @param product `{ id, name, details, image, price, categoryName, qr_code, allSites, sources, onlineVisible }`
 * @param visibility from `useAdminOnlineVisibility`
 * @param actions `{ label, icon, onClick, disabled? }[]`
 */
export default function AdminProductDetails({ product, location, english, visibility, actions, onClose, codePlacement }) {
  // The viewer falls back to the card's mirrored primary photo until (or unless) the gallery loads.
  const images = useProductGallery(product.id, loadGallery, 'AdminProductDetails.loadGallery');

  const [printing, setPrinting] = useState(false);
  if (printing && product.qr_code) {
    return <QrSingleDialog location={location} ui={labelUi} product={product} english={english} onClose={onClose} />;
  }

  return (
    <ProductDetailsDialog
      Modal={Modal}
      codePlacement={codePlacement === 'header' || codePlacement === 'details' ? codePlacement : undefined}
      Badge={Badge}
      product={{ ...product, category: product.categoryName }}
      imageSrc={resolveImageUrl(product.image)}
      images={images}
      english={english}
      size="xl"
      stockTitle={english ? 'Stock by Store' : 'الأرصدة حسب المتجر'}
      rows={product.allSites.map((site) => ({ id: site.key, name: english ? site.nameEn : site.name, quantity: site.quantity }))}
      visibility={product.sources.map((source) => {
        const label = sourceName(source, english);
        return {
          id: source.store_id,
          label,
          name: english ? `Online visibility of ${product.name} from ${label}` : `ظهور ${product.name} من ${label} أونلاين`,
          checked: product.onlineVisible && source.enabled && source.visible,
          disabled: !product.onlineVisible || !source.enabled,
          disabledText: !product.onlineVisible ? (english ? 'Product hidden' : 'الصنف مخفي بالكامل') : (english ? 'Store hidden' : 'المتجر مخفي بالكامل'),
          busy: visibility.busyKey === `product-${product.id}-${source.store_id}`,
          onChange: () => visibility.toggleSource(product, source),
        };
      })}
      productSwitch={(
        <VisibilitySwitch
          english={english}
          label={product.onlineVisible ? (english ? 'Hide Product' : 'إخفاء المنتج') : (english ? 'Show Product' : 'إظهار المنتج')}
          name={english ? `Online visibility of ${product.name}` : `ظهور ${product.name} أونلاين`}
          checked={product.onlineVisible}
          busy={visibility.busyKey === `product-${product.id}`}
          onChange={() => visibility.toggleProduct(product)}
        />
      )}
      actions={(
        <>
          <Button variant="outline" icon={QrCode} disabled={!product.qr_code} onClick={() => setPrinting(true)}>{english ? 'Print QR Labels' : 'طباعة ملصقات QR'}</Button>
          {actions.map((action) => (
            <Button key={action.label} variant="outline" icon={action.icon} disabled={action.disabled} onClick={() => { onClose(); action.onClick(); }}>{action.label}</Button>
          ))}
        </>
      )}
      onClose={onClose}
    />
  );
}
