// The approved #86 product details window for the stores manager: every location's stock, per-store and
// product-wide online visibility (#59 comment 7133954258) and the card's actions, the same from the catalog and
// the inventory tab. The photo block is the read-only #98 gallery viewer over the card's saved gallery.
import { useState } from 'react';
import { QrSingleDialog } from '../../../../shared/ProductQrLabels.jsx';
import { labelUi } from './AdminQrLabels.jsx';
import ProductDetailsDialog from '../../../../shared/ProductDetailsDialog.jsx';
import VisibilitySwitch from '../../../../shared/VisibilitySwitch.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { list as listProductImages } from '../../api/productImagesApi.js';
import sourceSwitch from '../../../../shared/sourceSwitch.js';
import { useProductGallery } from '../../../../shared/useProductGallery.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { sourceName } from './adminOnlineVisibility.js';

const loadGallery = (productId, signal) => listProductImages(productId, { signal });

/**
 * @param list, onSelect, requested — see ProductDetailsDialog
 * @param product `{ id, name, details, image, price, categoryName, qr_code, allSites, sources, onlineVisible }`
 * @param visibility from `useAdminOnlineVisibility`
 * @param actions `{ label, onClick, disabled? }[]`
 */
export default function AdminProductDetails({ product, list, onSelect, requested, location, english, visibility, actions, onClose }) {
  // The viewer falls back to the card's mirrored primary photo until (or unless) the gallery loads.
  const images = useProductGallery(product.id, loadGallery, 'AdminProductDetails.loadGallery');

  const [printing, setPrinting] = useState(false);
  if (printing && product.qr_code) {
    return <QrSingleDialog location={location} ui={labelUi} product={product} english={english} onClose={() => setPrinting(false)} />;
  }

  function switchOf(storeId) {
    const source = product.sources.find((item) => item.store_id === storeId);
    return source ? sourceSwitch({
      product, source, label: sourceName(source, english), english,
      busy: visibility.busyKey === `product-${product.id}-${source.store_id}`,
      onChange: () => visibility.toggleSource(product, source),
    }) : null;
  }

  return (
    <ProductDetailsDialog
      Modal={Modal}
      product={{ ...product, category: product.categoryName }}
      list={list}
      onSelect={onSelect}
      requested={requested}
      imageSrc={resolveImageUrl(product.image)}
      images={images}
      english={english}
      stockLabel={english ? 'Stock' : 'المخزون'}
      stockTitle={english ? 'Stock by Store' : 'الأرصدة حسب المتجر'}
      rows={product.allSites.map((site) => ({
        id: site.key,
        name: english ? site.nameEn : site.name,
        quantity: site.quantity,
        online: site.kind === 'online' ? 'always' : switchOf(site.key),
      }))}
      productSwitch={(
        <VisibilitySwitch
          english={english}
          label={product.onlineVisible ? (english ? 'Online visible' : 'ظاهر أونلاين') : (english ? 'Hidden online' : 'مخفي أونلاين')}
          name={english ? `Online visibility of ${product.name}` : `ظهور ${product.name} أونلاين`}
          checked={product.onlineVisible}
          busy={visibility.busyKey === `product-${product.id}`}
          onChange={() => visibility.toggleProduct(product)}
        />
      )}
      actions={(
        <>
          <Button size="sm" variant="outline" disabled={!product.qr_code} onClick={() => setPrinting(true)}>{english ? 'Print QR Labels' : 'طباعة ملصقات QR'}</Button>
          {actions.map((action) => (
            <Button key={action.label} size="sm" variant="outline" disabled={action.disabled} onClick={action.onClick}>{action.label}</Button>
          ))}
        </>
      )}
      onClose={onClose}
    />
  );
}
