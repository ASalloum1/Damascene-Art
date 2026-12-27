import assert from 'node:assert/strict';
import test from 'node:test';
import { countryForZone, countryName, countryOptions, editCountry, usesPostalCode } from './countries.mjs';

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

test('the owner override drops IL, names Palestine and suggests Palestine for its zones (ADR 0050)', () => {
  for (const lang of ['ar', 'en']) assert.ok(!countryOptions(lang).some(option => option.value === 'IL'));
  assert.equal(countryName('PS', 'ar'), 'فلسطين');
  assert.equal(countryName('PS', 'en'), 'Palestine');
  assert.equal(editCountry('فلسطين'), 'PS');
  for (const zone of ['Asia/Jerusalem', 'Asia/Tel_Aviv', 'Israel', 'Asia/Gaza', 'Asia/Hebron']) {
    assert.equal(countryForZone(zone), 'PS');
  }
});

test('a form asks for a postal code only where the country has them (ADR 0050)', () => {
  for (const value of ['SY', 'سوريا', ' syria ', 'AE', 'QA', 'YE', 'HK']) assert.equal(usesPostalCode(value), false, value);
  for (const value of ['DE', 'LB', 'SA', 'US', 'PS', 'فلسطين', 'GH', 'Germany', '', null, 'سورييا']) assert.equal(usesPostalCode(value), true, String(value));
});
