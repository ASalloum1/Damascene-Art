// PROTOTYPE ONLY (#244). `/custom-order?variant=A|B|C` in a dev build: each variant is a
// different way to send a wholesale request («طلب جملة») next to the custom order.
// Loaded lazily by CustomOrderPage.jsx, so the normal page never pulls this in.

import { lazy, Suspense } from 'react';

const VARIANTS = {
  A: lazy(() => import('./VariantATypeSwitchPrototype.jsx')),
  B: lazy(() => import('./VariantBCustomOrderPrototype.jsx')),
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
