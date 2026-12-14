// #162 preview: compare a compact action, a new line and a catalog tile with ?addVariant=b|c|d.
import { ChevronLeft, ChevronRight, CirclePlus, LayoutGrid, Plus } from 'lucide-react';
import styles from './RefillAddVariants.module.css';

function CompactAction({ children, ...button }) {
  return (
    <button {...button} className={`${styles.add} ${styles.compact}`}>
      <Plus size={18} aria-hidden="true" />
      {children}
    </button>
  );
}

function NewLine({ children, ...button }) {
  return (
    <button {...button} className={`${styles.add} ${styles.line}`}>
      <CirclePlus size={19} aria-hidden="true" />
      {children}
    </button>
  );
}

function CatalogTile({ children, ...button }) {
  const { dir } = button;
  const Next = dir === 'ltr' ? ChevronRight : ChevronLeft;
  return (
    <button {...button} className={`${styles.add} ${styles.tile}`}>
      <LayoutGrid size={22} aria-hidden="true" />
      <span>
        {children}
        <small>{dir === 'ltr' ? 'Browse the full catalog' : 'تصفّح الكتالوج كاملاً'}</small>
      </span>
      <Next size={18} aria-hidden="true" />
    </button>
  );
}

const actions = { b: CompactAction, c: NewLine, d: CatalogTile };

export default function RefillAddVariant({ variant, english, ...button }) {
  const Add = actions[variant];
  return (
    <Add type="button" dir={english ? 'ltr' : 'rtl'} {...button}>
      {english ? 'Add Product' : 'إضافة منتج'}
    </Add>
  );
}
