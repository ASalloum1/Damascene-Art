// The approved #86 catalog (frontend/shared/ProductCatalog.jsx) with this app's UI parts and #129 QR row button.
import SharedProductCatalog from '../../../shared/ProductCatalog.jsx';
import ActionMenu from '../components/ui/ActionMenu.jsx';
import Badge from '../components/ui/Badge.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import FilterBar from '../components/ui/FilterBar.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './ProductsPage.module.css';

const UI = { ActionMenu, Badge, DataTable, FilterBar };
const QR_CLASSES = { cluster: styles.qrRowActions, button: styles.quickQrIconBtn, active: styles.quickQrIconBtnActive };

export default function ProductCatalog(props) {
  return <SharedProductCatalog {...props} ui={UI} qrClasses={QR_CLASSES} resolveImage={resolveImageUrl} />;
}
