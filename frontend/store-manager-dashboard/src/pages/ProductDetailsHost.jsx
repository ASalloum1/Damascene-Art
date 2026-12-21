// The approved product details window (#86 prototype, commit 24c50983), the same wherever it opens,
// with the #98 read-only gallery (primary first, scene thumbnails) once the saved gallery loads.
import { useCallback, useId } from 'react';
import styles from '../../../shared/ProductDetailsDialog.module.css';
import ProductDetailsDialog from '../../../shared/ProductDetailsDialog.jsx';
import { useProductGallery } from '../../../shared/useProductGallery.js';
import VisibilitySwitch from '../../../shared/VisibilitySwitch.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';

/** @param actions the prototype's detail actions `{ label, icon, disabled, disabledReason, onClick }[]` (everything but "View") */
export default function ProductDetailsHost({ product, english, onlineManager, visibility, actions, onClose }) {
  const reasonId = useId();
  const warehouseLabel = english ? 'Warehouse allowance' : 'منحة المستودع';
  const { request } = useStoreManager();
  const loadGallery = useCallback((productId, signal) => request('productImages', productId, signal), [request]);
  // The window keeps the card photo when the gallery cannot load.
  const gallery = useProductGallery(product.id, loadGallery, 'ProductDetailsHost.loadGallery');
  const images = gallery?.length
    ? gallery.map((image) => ({ ...image, image_url: resolveImageUrl(image.image_url) }))
    : null;
  return (
    <ProductDetailsDialog
      showCodeInDetails={onlineManager}
      Modal={Modal}
      Badge={Badge}
      product={{ ...product, category: product.categoryName }}
      imageSrc={resolveImageUrl(product.image)}
      images={images}
      english={english}
      size={onlineManager ? 'xl' : 'lg'}
      stockTitle={onlineManager ? (english ? 'Stock by Store' : 'الأرصدة حسب المتجر') : (english ? 'Branch Stock' : 'رصيد الفرع')}
      rows={product.locations.map((site) => ({ id: site.key, name: english ? site.nameEn : site.name, quantity: site.quantity }))}
      visibility={onlineManager ? (product.sources ?? []).map((source) => {
        const label = source.kind === 'warehouse' ? warehouseLabel : source.name;
        return {
          id: source.store_id,
          label,
          name: english ? `Online visibility of ${product.name} from ${label}` : `ظهور ${product.name} من ${label} أونلاين`,
          checked: product.onlineVisible && source.enabled && source.visible,
          disabled: !product.onlineVisible || !source.enabled,
          disabledText: !product.onlineVisible ? (english ? 'Product hidden' : 'الصنف مخفي بالكامل') : (english ? 'Store hidden' : 'المتجر مخفي بالكامل'),
          busy: visibility.savingKey === `product-${product.id}-${source.store_id}`,
          onChange: () => visibility.toggleProductSource(product, source),
        };
      }) : null}
      productSwitch={onlineManager ? (
        <VisibilitySwitch
          english={english}
          label={product.onlineVisible ? (english ? 'Hide Product' : 'إخفاء المنتج') : (english ? 'Show Product' : 'إظهار المنتج')}
          name={english ? `Online visibility of ${product.name}` : `ظهور ${product.name} أونلاين`}
          checked={product.onlineVisible}
          busy={visibility.savingKey === `product-${product.id}`}
          onChange={() => visibility.toggleProduct(product)}
        />
      ) : null}
      actions={actions.map((action, index) => action.disabledReason ? (
        <div className={styles.disabledAction} key={action.label}>
          <Button variant="outline" icon={action.icon} disabled aria-describedby={`${reasonId}-${index}`}>{action.label}</Button>
          <small id={`${reasonId}-${index}`}>{action.disabledReason}</small>
        </div>
      ) : (
        <Button key={action.label} variant="outline" icon={action.icon} disabled={action.disabled} onClick={() => { onClose(); action.onClick(); }}>{action.label}</Button>
      ))}
      onClose={onClose}
    />
  );
}
