// Photos of a saved card in the Admin «تعديل البطاقة» window: the shared live gallery and
// «مشهد تسويقي» section (approved #98 design A), saved through `/api/admin/products/{product}/images…`.
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useToast } from '../../components/ui/Toast.jsx';
import LiveCardGallery from '../../../../shared/LiveCardGallery.jsx';
import * as productImagesApi from '../../api/productImagesApi.js';
import * as sceneMarketingApi from '../../api/sceneMarketingApi.js';

/**
 * @param product the saved card ({ id, name })
 * @param onGalleryChanged called after the saved gallery changed (an edit or an added scene),
 *   so the catalog can refresh its primary photo when the window closes
 */
export default function AdminCardGallery({ product, onGalleryChanged }) {
  const { preferences } = useAuthPreferences();
  const { showToast } = useToast();
  return (
    <LiveCardGallery
      key={product.id}
      productId={product.id}
      productName={product.name}
      imagesApi={productImagesApi}
      sceneApi={sceneMarketingApi}
      english={preferences.language === 'en'}
      onGalleryChanged={onGalleryChanged}
      notify={showToast}
    />
  );
}
