// Stores manager's online-visibility rows and actions (#59 comment 7133954258), shared by the catalog and inventory.
import { useState } from 'react';
import { adminLocationRows } from '../../../../shared/productImpact.mjs';
import {
  describeApiError,
  updateOnlineSourceOrder,
  updateOnlineSourceStatus,
  updateProductOnlineSource,
  updateProductOnlineVisibility,
} from '../../api/adminApi.js';

/** The system locations' English names; their stored names are Arabic. Branches keep their own names. */
const SYSTEM_NAMES_EN = { warehouse: 'Central Warehouse', online: 'Online Store' };

export const sourceName = (source, english) => (source.kind === 'warehouse' ? (english ? 'Central Warehouse' : 'المستودع المركزي') : source.name);

/** Catalog rows with every location's stock and the product's online-visibility state. */
export function adminCatalogRows(products, stock, online) {
  const visibility = new Map((online?.products ?? []).map((product) => [product.id, product]));
  return products.map((product) => {
    const allSites = adminLocationRows(stock ?? {}, product.id).map((site) => ({ key: site.id, name: site.name, nameEn: SYSTEM_NAMES_EN[site.kind] ?? site.name, quantity: site.quantity }));
    return {
      ...product,
      categoryName: product.category?.name ?? '',
      stock: allSites.reduce((sum, site) => sum + site.quantity, 0),
      allSites,
      locations: allSites.filter((site) => site.quantity > 0),
      onlineVisible: visibility.get(product.id)?.online_visible !== false,
      sources: visibility.get(product.id)?.sources ?? [],
    };
  });
}

export function useAdminOnlineVisibility({ english, reload }) {
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');

  async function run(key, call, failure) {
    setBusyKey(key);
    setError('');
    try {
      await call();
      reload();
    } catch (runError) {
      console.error('useAdminOnlineVisibility.run: visibility update failed', { key, status: runError?.status });
      setError(describeApiError(runError, failure));
    } finally {
      setBusyKey('');
    }
  }

  return {
    busyKey,
    error,
    run,
    toggleStore: (source) => run(`source-${source.store_id}`, () => updateOnlineSourceStatus(source.store_id, !source.enabled), english ? 'The store could not be updated.' : 'تعذّر تحديث المتجر.'),
    toggleProduct: (product) => run(`product-${product.id}`, () => updateProductOnlineVisibility(product.id, !product.onlineVisible), english ? 'The product could not be updated.' : 'تعذّر تحديث ظهور المنتج.'),
    toggleSource: (product, source) => run(`product-${product.id}-${source.store_id}`, () => updateProductOnlineSource(product.id, source.store_id, !source.visible), english ? 'The product source could not be saved.' : 'تعذّر حفظ اختيار المنتج.'),
    moveStore: (sources, index, offset) => {
      const ids = sources.map((source) => source.store_id);
      const target = index + offset;
      if (target < 0 || target >= ids.length) return;
      [ids[index], ids[target]] = [ids[target], ids[index]];
      run('source-order', () => updateOnlineSourceOrder(ids), english ? 'The source order could not be saved.' : 'تعذّر حفظ ترتيب المصادر.');
    },
  };
}
