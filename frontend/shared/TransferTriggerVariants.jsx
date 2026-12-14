// #162 preview: compare a field action, catalog row and centered tile with ?triggerVariant=b|c|d.
import { ArrowLeftRight, ChevronLeft, ChevronRight, LayoutGrid, PackagePlus } from 'lucide-react';
import styles from './TransferTriggerVariants.module.css';

function FieldAction({ english, children, ...button }) {
  return (
    <button {...button} className={`${styles.trigger} ${styles.field}`}>
      {children || <strong>{english ? 'Product' : 'المنتج'}</strong>}
      <span className={styles.action}>
        <LayoutGrid size={17} aria-hidden="true" />
        {children ? (english ? 'Change product' : 'تغيير المنتج') : (english ? 'Choose product' : 'اختر المنتج')}
      </span>
    </button>
  );
}

function CatalogRow({ english, children, ...button }) {
  const Next = english ? ChevronRight : ChevronLeft;
  return (
    <button {...button} className={`${styles.trigger} ${styles.row}`}>
      {children || (
        <>
          <span className={styles.gridIcon}><LayoutGrid size={21} aria-hidden="true" /></span>
          <span>
            <strong>{english ? 'Choose product' : 'اختر المنتج'}</strong>
            <small>{english ? 'Browse products at the sending location' : 'تصفّح منتجات موقع الإرسال'}</small>
          </span>
        </>
      )}
      <span className={styles.action}>
        {children && (english ? 'Change product' : 'تغيير المنتج')}
        <Next size={20} aria-hidden="true" />
      </span>
    </button>
  );
}

function ProductTile({ english, children, ...button }) {
  return (
    <button {...button} className={`${styles.trigger} ${styles.tile}`}>
      {children ? (
        <>
          {children}
          <span className={styles.action}>
            <ArrowLeftRight size={19} aria-hidden="true" />
            {english ? 'Change product' : 'تغيير المنتج'}
          </span>
        </>
      ) : (
        <span className={styles.tilePrompt}>
          <PackagePlus size={24} aria-hidden="true" />
          <strong>{english ? 'Choose product' : 'اختر المنتج'}</strong>
        </span>
      )}
    </button>
  );
}

const triggers = { b: FieldAction, c: CatalogRow, d: ProductTile };

export default function TransferTriggerVariant({ variant, ...props }) {
  const Trigger = triggers[variant];
  return <Trigger type="button" {...props} />;
}
