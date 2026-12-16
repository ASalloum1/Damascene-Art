// Admin «توليد المشهد التسويقي» (#280 prototype: 3 structurally distinct variants via ?variant=).
import { useCallback, useEffect, useState } from 'react';
import {
  fetchSceneThemes,
  generateMarketingScene,
  saveMarketingScene,
} from '../api/sceneMarketingApi.js';
import { fetchProducts } from '../api/adminApi.js';
import * as productImagesApi from '../api/productImagesApi.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { useToast } from '../components/ui/Toast.jsx';
import MarketingSceneWorkspace from '../../../shared/marketingScene/MarketingSceneWorkspace.jsx';

const SCENE_API = {
  fetchSceneThemes,
  generateMarketingScene,
  saveMarketingScene,
};

export default function MarketingScenePage({ navigationOptions, onFilterChange }) {
  const { showToast } = useToast();
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchProducts({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setProducts(data?.products ?? []);
          setProductsError(false);
        }
      })
      .catch((loadError) => {
        if (!controller.signal.aborted && loadError?.name !== 'AbortError') {
          setProductsError(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setProductsLoading(false);
      });
    return () => controller.abort();
  }, [reloadTick]);

  const handleRetryProducts = useCallback(() => {
    setProductsLoading(true);
    setProductsError(false);
    setReloadTick((tick) => tick + 1);
  }, []);

  return (
    <MarketingSceneWorkspace
      navigationOptions={navigationOptions}
      onFilterChange={onFilterChange}
      products={products}
      productsLoading={productsLoading}
      productsError={productsError}
      onRetryProducts={handleRetryProducts}
      api={SCENE_API}
      listProductImages={productImagesApi.list}
      resolveImageUrl={resolveImageUrl}
      notify={showToast}
    />
  );
}
