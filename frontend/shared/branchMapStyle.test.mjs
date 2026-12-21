import assert from 'node:assert/strict';
import test from 'node:test';
import { localizeStyle } from './branchMapStyle.mjs';

const style = () => ({
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#eee' } },
    { id: 'road', type: 'symbol', layout: { 'text-field': ['get', 'name'] }, paint: { 'text-color': '#333' } },
    { id: 'shield', type: 'symbol', layout: { 'text-field': ['get', 'ref'] } },
  ],
});

test('street labels follow the interface language and fall back to the local name', () => {
  const ar = localizeStyle(style(), false, false).layers;
  assert.deepEqual(ar[1].layout['text-field'], ['coalesce', ['get', 'name:ar'], ['get', 'name_ar'], ['get', 'name']]);
  assert.deepEqual(ar[1].paint, { 'text-color': '#333' });
  const en = localizeStyle(style(), true, false).layers;
  assert.deepEqual(en[1].layout['text-field'],
    ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name_en'], ['get', 'name']]);
  assert.deepEqual(en[2].layout['text-field'], ['get', 'ref']);
  assert.equal(en[0].layout, undefined);
});

test('dark maps give the labels light text on a dark halo', () => {
  const [, road, shield] = localizeStyle(style(), false, true).layers;
  assert.equal(road.paint['text-color'], '#ede7d9');
  assert.equal(road.paint['text-halo-color'], '#161821');
  assert.equal(shield.paint, undefined);
});
