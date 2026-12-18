import { PAST_ROW_VARIANTS } from './pastRowVariant.mjs';
import styles from './PastRowSwitcher.module.css';

/** Development-only switcher for the owner's pick of the past-order row (#297, #300). */
export default function PastRowSwitcher({ value, onChange }) {
  function choose(variant) {
    const url = new URL(window.location.href);
    if (variant === 'A') url.searchParams.delete('variant');
    else url.searchParams.set('variant', variant);
    window.history.replaceState(window.history.state, '', url);
    onChange(variant);
  }

  return (
    <div className={styles.switcher} role="group" aria-label="Past order row design" dir="ltr">
      <span>variant</span>
      {PAST_ROW_VARIANTS.map((variant) => (
        <button key={variant} type="button" aria-pressed={value === variant} onClick={() => choose(variant)}>{variant}</button>
      ))}
    </div>
  );
}
