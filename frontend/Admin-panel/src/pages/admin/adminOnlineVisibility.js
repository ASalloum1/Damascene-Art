// Stores manager's online-visibility rows and actions (#59 comment 7133954258), shared by the catalog and inventory.
import { useState } from 'react';
import { useToast } from '../../components/ui/Toast.jsx';
import { productCategoryNames } from '../../../../shared/displayCategoryName.mjs';
import { adminLocationRows } from '../../../../shared/productImpact.mjs';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import {
  describeApiError,
  updateOnlineSourceOrder,
  updateOnlineSourceStatus,
  updateProductOnlineSource,
  updateProductOnlineVisibility,
} from '../../api/adminApi.js';

export const sourceName = (source, english) => (source.kind === 'warehouse' && !english ? 'المستودع المركزي' : storeDisplayName(source, english));

/** Catalog rows with every location's stock and the product's online-visibility state. */
export function adminCatalogRows(products, stock, online) {
  const visibility = new Map((online?.products ?? []).map((product) => [product.id, product]));
  return products.map((product) => {
    const allSites = adminLocationRows(stock ?? {}, product.id).map((site) => ({ key: site.id, kind: site.kind, name: site.name, nameEn: storeDisplayName(site, true), quantity: site.quantity, stocked: site.stocked }));
    return {
      ...product,
      ...productCategoryNames(product),
      stock: allSites.reduce((sum, site) => sum + site.quantity, 0),
      allSites,
      locations: allSites,
      onlineVisible: visibility.get(product.id)?.online_visible !== false,
      sources: visibility.get(product.id)?.sources ?? [],
    };
  });
}

/** A failed change is an operation error: it shows as the app's toast (#243, owner decisions 17.3 and Q52). */
export function useAdminOnlineVisibility({ english, reload }) {
  const { showToast } = useToast();
  const [busyKey, setBusyKey] = useState('');

  async function run(key, call, failure) {
    setBusyKey(key);
    try {
      await call();
      reload();
      return true;
    } catch (runError) {
      console.error('useAdminOnlineVisibility.run: visibility update failed', { key, status: runError?.status });
      showToast({ message: describeApiError(runError, failure), type: 'error' });
      return false;
    } finally {
      setBusyKey('');
    }
  }

  return {
    busyKey,
    run,
    toggleStore: (source) => run(`source-${source.store_id}`, () => updateOnlineSourceStatus(source.store_id, !source.enabled), english ? 'The store could not be updated.' : 'تعذّر تحديث المتجر.'),
    toggleProduct: (product) => run(`product-${product.id}`, () => updateProductOnlineVisibility(product.id, !product.onlineVisible), english ? 'The product could not be updated.' : 'تعذّر تحديث ظهور المنتج.'),
    toggleSource: (product, source) => run(`product-${product.id}-${source.store_id}`, () => updateProductOnlineSource(product.id, source.store_id, !source.visible), english ? 'The product source could not be saved.' : 'تعذّر حفظ اختيار المنتج.'),
    moveStore: (sources, index, offset) => {
      const ids = sources.map((source) => source.store_id);
      const target = index + offset;
      if (target < 0 || target >= ids.length) return;
      const [moved] = ids.splice(index, 1);
      ids.splice(target, 0, moved);
      run('source-order', () => updateOnlineSourceOrder(ids), english ? 'The source order could not be saved.' : 'تعذّر حفظ ترتيب المصادر.');
    },
  };
}
