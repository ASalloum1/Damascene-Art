export const visitDefaults = {
  coordinates: '', opens: '10:00', closes: '22:00', off: [5],
  name_en: '', address_en: '', description_en: '',
};

// Keep even coordinates near zero in the decimal format accepted by the field.
const decimal = new Intl.NumberFormat('en-US', { useGrouping: false, maximumSignificantDigits: 17 });
export function formatCoordinates(visit) {
  return visit?.lat == null || visit?.lng == null ? '' : `${decimal.format(visit.lat)}, ${decimal.format(visit.lng)}`;
}

// Let the API validate ranges, but never send a malformed pair as a cleared pin.
export function parseCoordinates(value) {
  const match = value.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,،]\s*([+-]?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export function parsePoint(value) {
  const point = parseCoordinates(value);
  return point && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 ? point : null;
}
