// R-IMG Hub, e13c4f18. ProductsHubChrome supplies the header action slot.
import { Grid2X2, List, Plus } from 'lucide-react';
import catalog from './productCatalog.module.css';

export function CatalogControls(props) {
  const { Button, english, view, setView, onAdd } = props;
  return (
    <>
      <div className={catalog.viewToggle} role="group" aria-label={english ? 'Product view' : 'طريقة عرض المنتجات'}>
        <Button size="sm" aria-pressed={view === 'table'} variant={view === 'table' ? 'primary' : 'ghost'} icon={List} aria-label={english ? 'Table view' : 'عرض الجدول'} onClick={() => setView('table')} />
        <Button size="sm" aria-pressed={view === 'grid'} variant={view === 'grid' ? 'primary' : 'ghost'} icon={Grid2X2} aria-label={english ? 'Grid view' : 'عرض الشبكة'} onClick={() => setView('grid')} />
      </div>
      <Button icon={Plus} onClick={onAdd}>
        {english ? 'Add Product' : 'إضافة منتج'}
      </Button>
    </>
  );
}

export function CatalogLoadError(props) {
  const { Button, english, retry } = props;
  return (
    <div role="alert" className={catalog.loadError}>
      {english ? 'Could not load products.' : 'تعذّر تحميل المنتجات.'}
      <Button variant="outline" size="sm" onClick={retry}>{english ? 'Retry' : 'إعادة المحاولة'}</Button>
    </div>
  );
}
