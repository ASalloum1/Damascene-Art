// PROTOTYPE ONLY (#250, branch prototype/250-customer-account). Remove with the prototype.
// Builds a page that renders the variant chosen by ?variant= (A by default) with the
// same props the storefront passes, plus the floating switcher in development.
import { Suspense } from 'react';
import { PrototypeSwitcher } from './PrototypeSwitcher.jsx';
import { usePrototypeVariant } from './prototypeParams.js';

/**
 * @param {string} screen  key the tab remembers the choice under
 * @param {{ key: string, name: { ar: string, en: string }, Component: import('react').ComponentType }[]} variants
 * @param {{ states?: boolean | string[], placement?: 'bottom' | 'top-on-phone' }} [options]
 *   states: the B/C variants honour ?state= (true: loading, empty, error; or the screen's own list)
 */
export function createVariantPage(screen, variants, { states = false, placement = 'bottom' } = {}) {
  const keys = variants.map((variant) => variant.key);
  const switcherVariants = variants.map(({ key, name }) => ({ key, name }));

  function VariantPage(props) {
    const current = usePrototypeVariant(screen, keys);
    const { Component } = variants.find((variant) => variant.key === current) ?? variants[0];
    return (
      <>
        <Suspense fallback={null}>
          <Component {...props} />
        </Suspense>
        <PrototypeSwitcher screen={screen} variants={switcherVariants} current={current} states={states} placement={placement} />
      </>
    );
  }
  VariantPage.displayName = `VariantPage(${screen})`;
  return VariantPage;
}
