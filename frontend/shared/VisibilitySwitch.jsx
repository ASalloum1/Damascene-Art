// The online-visibility switch (#86): on the product, on a store and on a category.
import Switch from './ui/Switch.jsx';

export default function VisibilitySwitch({ label, name, checked, disabled = false, disabledText, iconOnly = false, english = false, busy = false, onChange }) {
  const titleText = disabled
    ? disabledText || (english ? 'Store hidden' : 'المتجر مخفي بالكامل')
    : checked
      ? (english ? 'Online visible' : 'ظاهر أونلاين')
      : (english ? 'Hidden online' : 'مخفي أونلاين');
  return <Switch checked={checked} onChange={onChange} name={name} label={iconOnly ? null : label} title={titleText} disabled={disabled} busy={busy} />;
}
