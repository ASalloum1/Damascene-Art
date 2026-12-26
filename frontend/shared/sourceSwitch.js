/** The switch that sells a product online from one place, for `VisibilitySwitch`. `label` is the place's name. */
export default function sourceSwitch({ product, source, label, english, busy, onChange }) {
  return {
    name: english ? `Online visibility of ${product.name} from ${label}` : `ظهور ${product.name} من ${label} أونلاين`,
    checked: product.onlineVisible && source.enabled && source.visible,
    disabled: !product.onlineVisible || !source.enabled,
    disabledText: product.onlineVisible ? (english ? 'Store hidden' : 'المتجر مخفي بالكامل') : (english ? 'Product hidden' : 'المنتج مخفي بالكامل'),
    busy,
    onChange,
  };
}
