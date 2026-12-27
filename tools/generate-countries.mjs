// Run with Node (full ICU) against an installed IANA tzdb, with internet. Review the JSON diff before updating.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function rows(file) {
  return readFileSync(join(process.argv[2] ?? '/usr/share/zoneinfo', file), 'utf8')
    .split('\n').filter(line => line && !line.startsWith('#')).map(line => line.split(/\s+/));
}

// Owner decision (ADR 0050): leave out IL, suggest PS for its zones, and name PS «فلسطين» /
// "Palestine". Empty these three constants to undo it.
const EXCLUDED = new Set(['IL']);
const RENAMED = { PS: { ar: 'فلسطين', en: 'Palestine' } };
const REASSIGNED = { IL: 'PS' };

// Google's address formats, one fixed version (ADR 0050). %Z in a format is the postal code. A country without a
// format of its own has the default one, which has none.
const FORMATS = 'https://raw.githubusercontent.com/google/libaddressinput/81eb9628382b07d371d8ea0b11badf7de3857fd5'
  + '/common/src/main/java/com/google/i18n/addressinput/common/RegionDataConstants.java';
const answer = await fetch(FORMATS);
if (!answer.ok) throw new Error('No address formats: ' + answer.status);
const java = (await answer.text()).replace(/"\s*\+\s*"/g, '');
const formats = Object.fromEntries([...java.matchAll(/map\.put\(\s*"(\w\w)",\s*("(?:[^"\\]|\\.)*")\)/g)]
  .map(([, code, text]) => [code, JSON.parse(JSON.parse(text)).fmt ?? '']));

const ar = new Intl.DisplayNames('ar', { type: 'region', fallback: 'none' });
const en = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const countries = {};
for (const [code] of rows('iso3166.tab')) {
  if (EXCLUDED.has(code)) continue;
  const names = RENAMED[code] ?? { ar: ar.of(code), en: en.of(code) };
  if (!names.ar || !names.en) throw new Error('Missing translation for ' + code);
  countries[code] = names;
}

// These have postal codes by the Universal Postal Union, although Google's format leaves them out (ADR 0050):
// https://www.upu.int/UPU/media/upu/documents/PostCode/General-Addressing-Issues.pdf, chapter 1, August 2026.
const WITH_CODES_BY_UPU = new Set(['CD', 'DJ', 'GH', 'GY', 'KI', 'KN', 'LC', 'MS', 'MW', 'PA', 'PS', 'TL', 'UG']);
const withoutPostalCodes = Object.keys(countries).filter(code => {
  if (!Object.hasOwn(formats, code)) throw new Error('Unknown address format for ' + code);
  return !formats[code].includes('%Z') && !WITH_CODES_BY_UPU.has(code);
});

const zones = {};
for (const [tabCode, , zone] of rows('zone.tab')) {
  const code = REASSIGNED[tabCode] ?? tabCode;
  if (EXCLUDED.has(code)) continue;
  if (!countries[code]) throw new Error('Unknown country for ' + zone);
  zones[zone] = code;
}
// A zone.tab entry can itself be a link. Its own country always wins.
for (const [type, target, alias] of rows('tzdata.zi')) {
  if (type === 'L' && zones[target]) zones[alias] ??= zones[target];
}

console.log(JSON.stringify({ countries, withoutPostalCodes, zones }, null, 2));
