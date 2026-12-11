// PROTOTYPE ONLY (#244). `/custom-order?variant=C` in a dev build: the approved stepped
// form for a custom order («طلب مخصص») or a wholesale request («طلب جملة»).
// Loaded lazily by CustomOrderPage.jsx, so the normal page never pulls this in.

import { lazy, Suspense } from 'react';

const VARIANTS = {
  C: lazy(() => import('./VariantCStepsPrototype.jsx')),
};

export default function CustomOrderPrototype({ variant, onNavigate }) {
  const Variant = VARIANTS[variant];
  return (
    <Suspense fallback={null}>
      <Variant key={variant} onNavigate={onNavigate} />
    </Suspense>
  );
}
