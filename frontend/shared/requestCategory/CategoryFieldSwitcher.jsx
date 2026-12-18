import { CATEGORY_FIELD_VARIANTS } from './requestCategory.mjs';
import styles from './CategoryFieldSwitcher.module.css';

/** Development-only switcher for the owner's pick among the category field designs (#326). */
export default function CategoryFieldSwitcher({ value, onChange }) {
  function choose(variant) {
    const url = new URL(window.location.href);
    if (variant === 'A') url.searchParams.delete('categoryField');
    else url.searchParams.set('categoryField', variant);
    window.history.replaceState(window.history.state, '', url);
    onChange(variant);
  }

  return (
    <div className={styles.switcher} role="group" aria-label="Category field design" dir="ltr">
      <span>categoryField</span>
      {CATEGORY_FIELD_VARIANTS.map((variant) => (
        <button key={variant} type="button" aria-pressed={value === variant} onClick={() => choose(variant)}>{variant}</button>
      ))}
    </div>
  );
}
