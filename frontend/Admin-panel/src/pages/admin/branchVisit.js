export const visitDefaults = {
  coordinates: '', opens: '10:00', closes: '22:00', off: [5],
  name_en: '', address_en: '', description_en: '',
};

// Keep even coordinates near zero in the decimal format accepted by the field.
const decimal = new Intl.NumberFormat('en-US', { useGrouping: false, maximumSignificantDigits: 17 });
export function formatCoordinates(visit) {
  return visit?.lat == null || visit?.lng == null ? '' : `${decimal.format(visit.lat)}, ${decimal.format(visit.lng)}`;
}

export function parsePoint(value) {
  const match = value.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,،]\s*([+-]?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
