// PROTOTYPE ONLY (#250, branch prototype/250-customer-account). Remove with the prototype.
// Builds a page that renders the variant chosen by ?variant= (A by default) with the
// same props the storefront passes, plus the floating switcher in development.
import { Suspense } from 'react';
import { PrototypeSwitcher } from './PrototypeSwitcher.jsx';
import { usePrototypeVariant, useRegisterPageSwitcher } from './prototypeParams.js';

/**
 * @param {string} screen  key the tab remembers the choice under
 * @param {{ key: string, name: { ar: string, en: string }, Component: import('react').ComponentType }[]} variants
 * @param {{ states?: boolean }} [options]  states: the B/C variants honour ?state=
 */
export function createVariantPage(screen, variants, { states = false } = {}) {
  const keys = variants.map((variant) => variant.key);
  const switcherVariants = variants.map(({ key, name }) => ({ key, name }));

  function VariantPage(props) {
    const current = usePrototypeVariant(screen, keys);
    useRegisterPageSwitcher();
    const { Component } = variants.find((variant) => variant.key === current) ?? variants[0];
    return (
      <>
        <Suspense fallback={null}>
          <Component {...props} />
        </Suspense>
        <PrototypeSwitcher screen={screen} variants={switcherVariants} current={current} states={states} />
      </>
    );
  }
  VariantPage.displayName = `VariantPage(${screen})`;
  return VariantPage;
}
