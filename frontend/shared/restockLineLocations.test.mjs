import assert from 'node:assert/strict';
import test from 'node:test';
import { comparisonLocations } from './restockLineLocations.mjs';

test('the branch comparison lists the warehouse, the branches by name, then the online store', () => {
  // The server sends every location by name.
  const sent = [
    { id: 5, name: 'Aleppo', kind: 'physical' },
    { id: 2, name: 'Damascene Art Online', kind: 'online' },
    { id: 4, name: 'Homs', kind: 'physical' },
    { id: 1, name: 'المستودع المركزي', kind: 'warehouse' },
  ];
  assert.deepEqual(comparisonLocations(sent).map((location) => location.id), [1, 5, 4, 2]);
  assert.equal(sent[0].id, 5, 'the payload itself keeps its order');
});
