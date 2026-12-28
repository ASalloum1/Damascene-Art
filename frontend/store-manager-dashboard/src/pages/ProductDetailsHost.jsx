// The approved product details window (#86 prototype, commit 24c50983), the same wherever it opens,
// with the #98 read-only gallery (primary first, scene thumbnails) once the saved gallery loads.
import { useCallback, useId } from 'react';
import styles from '../../../shared/ProductDetailsDialog.module.css';
import ProductDetailsDialog from '../../../shared/ProductDetailsDialog.jsx';
import { storeDisplayName } from '../../../shared/storeDisplayName.mjs';
import sourceSwitch from '../../../shared/sourceSwitch.js';
import { useProductGallery } from '../../../shared/useProductGallery.js';
import VisibilitySwitch from '../../../shared/VisibilitySwitch.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';

/**
 * @param list, onSelect, requested — see ProductDetailsDialog
 * @param actions the prototype's detail actions `{ label, disabled, disabledReason, onClick }[]` (everything but "View")
 */
export default function ProductDetailsHost({ product, list, onSelect, requested, english, onlineManager, visibility, actions, onClose }) {
  const reasonId = useId();
  const { request } = useStoreManager();
  const loadGallery = useCallback((productId, signal) => request('productImages', productId, signal), [request]);
  // The window keeps the card photo when the gallery cannot load.
  const gallery = useProductGallery(product.id, loadGallery, 'ProductDetailsHost.loadGallery');
  const images = gallery?.length
    ? gallery.map((image) => ({ ...image, image_url: resolveImageUrl(image.image_url) }))
    : null;
  // The online manager sees what the warehouse gives, not what it holds (ADR 0006).
  function placeRow(site) {
    const source = product.sources?.find((item) => item.store_id === site.key);
    const label = source ? storeDisplayName(source, english) : (english ? site.nameEn : site.name);
    return {
      id: site.key,
      name: label,
      note: source?.kind === 'warehouse' ? (english ? 'Warehouse allowance' : 'منحة المستودع') : null,
      quantity: site.quantity,
      online: source ? sourceSwitch({
        product, source, label, english,
        busy: visibility.savingKey === `product-${product.id}-${source.store_id}`,
        onChange: () => visibility.toggleProductSource(product, source),
      }) : 'always',
    };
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
      stockLabel={onlineManager ? (english ? 'Available online' : 'المتاح أونلاين') : (english ? 'Branch Stock' : 'رصيد الفرع')}
      stockTitle={english ? 'Stock by Store' : 'الأرصدة حسب المتجر'}
      rows={onlineManager ? product.locations.map(placeRow) : []}
      productSwitch={onlineManager ? (
        <VisibilitySwitch
          english={english}
          label={product.onlineVisible ? (english ? 'Online visible' : 'ظاهر أونلاين') : (english ? 'Hidden online' : 'مخفي أونلاين')}
          name={english ? `Online visibility of ${product.name}` : `ظهور ${product.name} أونلاين`}
          checked={product.onlineVisible}
          busy={visibility.savingKey === `product-${product.id}`}
          onChange={() => visibility.toggleProduct(product)}
        />
      ) : null}
      actions={actions.map((action, index) => action.disabledReason ? (
        <div className={styles.disabledAction} key={action.label}>
          <Button size="sm" variant="outline" disabled aria-describedby={`${reasonId}-${index}`}>{action.label}</Button>
          <small id={`${reasonId}-${index}`}>{action.disabledReason}</small>
        </div>
      ) : (
        <Button key={action.label} size="sm" variant="outline" disabled={action.disabled} onClick={action.onClick}>{action.label}</Button>
      ))}
      onClose={onClose}
    />
  );
}
