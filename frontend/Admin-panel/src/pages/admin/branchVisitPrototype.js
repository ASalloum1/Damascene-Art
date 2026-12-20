export const visitDefaults = {
  coordinates: '', opens: '10:00', closes: '22:00', off: [5],
  name_en: '', address_en: '', description_en: '',
};

export function parsePoint(value) {
  const match = value.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,،]\s*([+-]?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
