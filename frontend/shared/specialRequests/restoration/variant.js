// Development only, removed after the owner's pick (#415): `?variant=` on the special requests
// page shows another look of the restoration mark and its pictures. A build always shows DEFAULT.
import { createContext, use } from 'react';

export const VARIANTS = {
  a: ['مثل اليوم', 'As today'],
  b: ['ثلاث صور في صفّ', 'Three in a row'],
  c: ['صورة كبيرة', 'One large picture'],
  d: ['الأصل بجانب التصوّر', 'Original beside proposal'],
};
const DEFAULT = 'b';

export function restorationVariant(asked) {
  return import.meta.env.DEV && Object.hasOwn(VARIANTS, asked ?? '') ? asked : DEFAULT;
}

export const RestorationVariantContext = createContext(DEFAULT);
export const useRestorationVariant = () => use(RestorationVariantContext);
