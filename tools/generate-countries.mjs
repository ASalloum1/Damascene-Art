// Run with Node (full ICU) against an installed IANA tzdb. Review the JSON diff before updating.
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

const ar = new Intl.DisplayNames('ar', { type: 'region', fallback: 'none' });
const en = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const countries = {};
for (const [code] of rows('iso3166.tab')) {
  if (EXCLUDED.has(code)) continue;
  const names = RENAMED[code] ?? { ar: ar.of(code), en: en.of(code) };
  if (!names.ar || !names.en) throw new Error('Missing translation for ' + code);
  countries[code] = names;
}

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

console.log(JSON.stringify({ countries, zones }, null, 2));
