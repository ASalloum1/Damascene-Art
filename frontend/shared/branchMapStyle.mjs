// Street and place labels in the interface language where the map has them, else the local name.
export function localizeStyle(style, en, dark) {
  for (const layer of style.layers) {
    if (!JSON.stringify(layer.layout?.['text-field'])?.includes('name')) continue;
    layer.layout['text-field'] = en
      ? ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name_en'], ['get', 'name']]
      : ['coalesce', ['get', 'name:ar'], ['get', 'name_ar'], ['get', 'name']];
    if (dark) {
      layer.paint = { ...layer.paint, 'text-color': '#ede7d9', 'text-halo-color': '#161821', 'text-halo-width': 1.5 };
    }
  }
  return style;
}
