import ProductLoadFailure from '../../../shared/ProductLoadFailure.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';

/** Above an order desk whose lines lack their photos and codes because the products did not load. */
export default function ProductsFailure({ catalog }) {
  const { t, english } = useDesk();
  if (!catalog.error) return null;
  return (
    <ProductLoadFailure
      compact
      title={t('تعذّر تحميل المنتجات', 'Could not load the products')}
      error={catalog.error}
      onRetry={catalog.refresh}
      english={english}
    />
  );
}
