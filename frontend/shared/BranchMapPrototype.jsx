import { useEffect, useRef, useState, useEffectEvent } from 'react';
import { LngLatBounds, Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import styles from './BranchMapPrototype.module.css';

setWorkerUrl(workerUrl);
const damascus = [36.301, 33.513];

async function loadStyle(en, dark, signal) {
  const response = await fetch('https://tiles.openfreemap.org/styles/' + (dark ? 'dark' : 'liberty'), { signal });
  if (!response.ok) throw new Error('Map style ' + response.status);
  const style = await response.json();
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

export default function BranchMapPrototype({ en, dark, branches, selected, onSelect, point, onPlace }) {
  const host = useRef(null);
  const [map, setMap] = useState(null);
  const [failed, setFailed] = useState(false);
  const place = useEffectEvent(({ lat, lng }) => onPlace?.(lat.toFixed(6) + ', ' + lng.toFixed(6)));
  const select = useEffectEvent(id => onSelect(id));

  useEffect(() => {
    const controller = new AbortController();
    let instance;
    const fail = () => { if (!controller.signal.aborted) setFailed(true); };
    loadStyle(en, dark, controller.signal).then(style => {
      if (controller.signal.aborted) return;
      instance = new Map({
        container: host.current, style, center: damascus, zoom: 13,
        attributionControl: { compact: false }, scrollZoom: false,
        locale: en ? {} : { 'NavigationControl.ZoomIn': 'تكبير', 'NavigationControl.ZoomOut': 'تصغير', 'Map.Title': 'خريطة الفروع' },
      });
      instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      instance.on('click', event => place(event.lngLat));
      instance.on('error', event => {
        if (event.sourceId === 'openmaptiles' || !instance.isStyleLoaded()) fail();
      });
      instance.on('load', () => { if (!controller.signal.aborted) setMap(instance); });
    }).catch(fail);
    return () => { controller.abort(); instance?.remove(); };
  }, [en, dark]);

  useEffect(() => {
    if (!map || !branches) return;
    const bounds = new LngLatBounds();
    const markers = branches.map(({ id, lat, lng, name }, index) => {
      bounds.extend([lng, lat]);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = styles.pin;
      button.dataset.branch = id;
      button.textContent = index + 1;
      button.setAttribute('aria-label', name);
      button.addEventListener('click', () => select(id));
      return new Marker({ element: button, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(map);
    });
    const fit = () => map.fitBounds(bounds, { padding: 56, maxZoom: 15, duration: 0 });
    fit();
    map.on('resize', fit);
    return () => { map.off('resize', fit); markers.forEach(marker => marker.remove()); };
  }, [map, branches]);

  useEffect(() => {
    for (const pin of host.current?.querySelectorAll('[data-branch]') ?? []) {
      pin.setAttribute('aria-pressed', String(pin.dataset.branch === String(selected)));
    }
  }, [map, selected, branches]);

  const lat = point?.lat;
  const lng = point?.lng;
  useEffect(() => {
    if (!map || branches) return;
    if (lat == null) {
      map.jumpTo({ center: damascus, zoom: 13 });
      return;
    }
    const marker = new Marker({ draggable: true }).setLngLat([lng, lat]).addTo(map);
    marker.on('dragend', () => place(marker.getLngLat()));
    map.jumpTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 15) });
    return () => marker.remove();
  }, [map, branches, lat, lng]);

  return <>
    <div className={styles.map} hidden={failed} ref={host} dir="ltr" />
    {failed && <p role="status">{en ? 'Map unavailable.' : 'تعذّر تحميل الخريطة.'}</p>}
  </>;
}
