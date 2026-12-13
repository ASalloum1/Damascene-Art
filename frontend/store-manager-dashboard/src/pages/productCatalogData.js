// Catalog rows and online-visibility handlers shared by the products and inventory tabs (#86 prototype data, wired to the API).
import { useMemo, useState } from 'react';
import { useStoreManager } from '../context/StoreManagerContext.jsx';

/**
 * Catalog rows for both roles. The online manager sees branches, the online store and the warehouse grant
 * (offered quantity), never warehouse stock (ADR 0006).
 */
export function useCatalogRows(data, { onlineManager, storeName }) {
  const rows = useMemo(() => (data?.products ?? []).map((product) => {
    const categoryName = product.category?.name ?? product.category ?? '';
    if (!onlineManager) {
      const stock = product.stock ?? 0;
      return { ...product, stock, labelStock: product.stock, categoryName, locations: [{ key: 'own', name: storeName, nameEn: storeName, quantity: stock }] };
    }
    const sources = product.sources ?? [];
    return {
      ...product,
      categoryName,
      labelStock: product.available_quantity ?? product.own_stock,
      stock: product.available_quantity ?? product.own_stock ?? 0,
      onlineVisible: product.online_visible !== false,
      locations: [
        ...sources.filter((source) => source.kind !== 'warehouse').map((source) => ({ key: source.store_id, name: source.name, nameEn: source.name, quantity: source.location_quantity ?? 0 })),
        { key: 'online', name: 'المتجر الإلكتروني', nameEn: 'Online Store', quantity: product.own_stock ?? 0 },
        ...sources.filter((source) => source.kind === 'warehouse').map((source) => ({ key: source.store_id, name: 'منحة المستودع', nameEn: 'Warehouse allowance', quantity: source.offered_quantity ?? 0 })),
      ],
    };
  }), [data, onlineManager, storeName]);
  const sources = useMemo(() => (data?.sources ?? []).map((source) => ({
    ...source,
    name: source.kind === 'warehouse' ? 'منحة المستودع' : source.name,
    nameEn: source.kind === 'warehouse' ? 'Warehouse allowance' : source.name,
  })), [data]);
  return { rows, sources };
}

/** Online manager's visibility switches and source order; each call refreshes the catalog. */
export function useOnlineVisibility({ english, refresh, sources, onError }) {
  const { request } = useStoreManager();
  const [savingKey, setSavingKey] = useState('');
  const [error, setError] = useState('');

  async function save(key, call, failure) {
    setSavingKey(key);
    setError('');
    try {
      await call();
      refresh();
    } catch (saveError) {
      console.error('useOnlineVisibility.save: online visibility update failed', { key, status: saveError?.status });
      if (onError) onError(failure);
      else setError(failure);
    } finally {
      setSavingKey('');
    }
  }

  return {
    savingKey,
    error,
    toggleStore: (source) => save(`source-${source.store_id}`, () => request('updateSourceStatus', source.store_id, !source.enabled), english ? 'The store could not be updated. Try again.' : 'تعذّر تحديث المصدر. أعد المحاولة.'),
    toggleProduct: (product) => save(`product-${product.id}`, () => request('updateProductOnlineVisibility', product.id, !product.onlineVisible), english ? 'The product could not be updated. Try again.' : 'تعذّر تحديث ظهور المنتج. أعد المحاولة.'),
    toggleProductSource: (product, source) => save(`product-${product.id}-${source.store_id}`, () => request('updateProductSource', product.id, source.store_id, !source.visible), english ? 'The product source could not be saved. Try again.' : 'تعذّر حفظ اختيار المنتج. أعد المحاولة.'),
    moveStore: (index, offset) => {
      const ids = sources.map((source) => source.store_id);
      const target = index + offset;
      if (target < 0 || target >= ids.length) return;
      const [moved] = ids.splice(index, 1);
      ids.splice(target, 0, moved);
      save('source-order', () => request('updateSourceOrder', ids), english ? 'The source order could not be saved. Try again.' : 'تعذّر حفظ ترتيب المصادر. أعد المحاولة.');
    },
  };
}
