// Development only, removed after the owner's pick (#390): `?variant=a|b|c|d` places the Google button.
export const VARIANTS = { a: 'فوق النموذج', b: 'تحت زر الدخول', c: 'باللوحة الكحلية', d: 'بجانب العنوان' };

export function googleVariant() {
  const asked = new URLSearchParams(window.location.search).get('variant');
  return Object.hasOwn(VARIANTS, asked ?? '') ? asked : 'a';
}
