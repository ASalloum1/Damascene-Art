import assert from 'node:assert/strict';
import test from 'node:test';
import { countryForZone, countryName, editCountry } from './countries.mjs';

test('country suggestions respect zone.tab territories, legacy zone IDs and the Syria fallback', () => {
  for (const [zone, code] of [
    ['Europe/Berlin', 'DE'], ['Europe/Stockholm', 'SE'], ['America/Toronto', 'CA'],
    ['Asia/Calcutta', 'IN'], ['Europe/Kiev', 'UA'], ['Asia/Damascus', 'SY'],
    ['UTC', 'SY'], [undefined, 'SY'], ['unknown', 'SY'], ['constructor', 'SY'],
  ]) assert.equal(countryForZone(zone), code);
});

test('legacy country text stays verbatim for display and only matching names can be selected on edit', () => {
  assert.equal(countryName('DE', 'ar'), 'ألمانيا');
  assert.equal(countryName('SY', 'en'), 'Syria');
  assert.equal(countryName('Syria', 'ar'), 'Syria');
  assert.equal(countryName('سوريا', 'en'), 'سوريا');
  assert.equal(editCountry(' syria '), 'SY');
  assert.equal(editCountry('ألمانيا'), 'DE');
  assert.equal(editCountry('LB'), 'LB');
  assert.equal(editCountry('سورييا'), '');
  assert.equal(editCountry(null), '');
});
