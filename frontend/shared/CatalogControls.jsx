// R-IMG Hub, e13c4f18. The products page puts them at the end of its tabs' row (TabActions).
import { Grid2X2, List, Plus } from 'lucide-react';
import ProductLoadFailure from './ProductLoadFailure.jsx';
import catalog from './productCatalog.module.css';

export function CatalogControls(props) {
  const { Button, english, view, setView, onAdd } = props;
  return (
    <>
      <div className={catalog.viewToggle} role="group" aria-label={english ? 'Product view' : 'طريقة عرض المنتجات'}>
        <button type="button" className={catalog.view} aria-pressed={view === 'table'} aria-label={english ? 'Table view' : 'عرض الجدول'} onClick={() => setView('table')}><List size={18} aria-hidden="true" /></button>
        <button type="button" className={catalog.view} aria-pressed={view === 'grid'} aria-label={english ? 'Grid view' : 'عرض الشبكة'} onClick={() => setView('grid')}><Grid2X2 size={18} aria-hidden="true" /></button>
      </div>
      <Button icon={Plus} disabled={!onAdd} onClick={onAdd}>
        {english ? 'Add Product' : 'إضافة منتج'}
      </Button>
    </>
  );
}

export function CatalogLoadError({ error, english, retry }) {
  return <ProductLoadFailure title={english ? 'Could not load products' : 'تعذّر تحميل المنتجات'} error={error} onRetry={retry} english={english} />;
}
