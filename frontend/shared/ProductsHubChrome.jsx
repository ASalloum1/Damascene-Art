import PageHead from './staffShell/PageHead.jsx';
import PageTabs from './ui/PageTabs.jsx';

/** The products page (#86): its parts under one name, for the admin and the managers. */
export default function ProductsHubChrome({ english, tabs, activeTab, onSelect, children }) {
  return (
    <>
      <PageHead />
      <PageTabs name="products" tabs={tabs} active={activeTab} onSelect={onSelect} english={english} label={english ? 'Product sections' : 'أقسام إدارة المنتجات'}>
        {children}
      </PageTabs>
    </>
  );
}
