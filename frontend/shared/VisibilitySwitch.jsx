// The online-visibility switch (#86): on the product, on a store and on a category.
import Switch from './ui/Switch.jsx';

const STATES = {
  shown: { ar: ['ظاهر', 'مخفي'], en: ['Shown', 'Hidden'] },
  sells: { ar: ['يبيع', 'متوقف'], en: ['Selling', 'Stopped'] },
};

/**
 * @param {React.ReactNode} [label] — what the switch belongs to; without it the switch says only its state
 * @param {'shown'|'sells'|null} [states] — the pair of words for on and off, null where the label says the state itself
 */
export default function VisibilitySwitch({ label, name, checked, disabled = false, disabledText, states = label ? null : 'shown', english = false, busy = false, onChange }) {
  const titleText = disabled
    ? disabledText || (english ? 'Store hidden' : 'المتجر مخفي بالكامل')
    : checked
      ? (english ? 'Online visible' : 'ظاهر أونلاين')
      : (english ? 'Hidden online' : 'مخفي أونلاين');
  return <Switch checked={checked} onChange={onChange} name={name} label={label} states={states ? STATES[states][english ? 'en' : 'ar'] : undefined} title={titleText} disabled={disabled} busy={busy} />;
}
