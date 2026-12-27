import data from '../../backend/resources/countries.json' with { type: 'json' };

const { countries, withoutPostalCodes, zones } = data;
const options = new Map();

export function countryOptions(lang) {
  if (!options.has(lang)) {
    const collator = new Intl.Collator(lang);
    options.set(lang, Object.entries(countries)
      .map(([value, names]) => ({ value, label: names[lang] }))
      .sort((a, b) => collator.compare(a.label, b.label)));
  }
  return options.get(lang);
}

export function countryName(value, lang) {
  return countries[value]?.[lang] ?? value;
}

export function editCountry(value) {
  const text = value?.trim() ?? '';
  if (Object.hasOwn(countries, text)) return text;
  const lower = text.toLowerCase();
  return Object.keys(countries).find(code =>
    countries[code].ar === text || countries[code].en.toLowerCase() === lower) ?? '';
}

/** Whether a form asks for a postal code: the server keeps none for a country that has none (ADR 0050). */
export function usesPostalCode(value) {
  return !withoutPostalCodes.includes(editCountry(value));
}

export function countryForZone(zone) {
  return Object.hasOwn(zones, zone) ? zones[zone] : 'SY';
}

export function suggestedCountry() {
  try {
    return countryForZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return 'SY';
  }
}
