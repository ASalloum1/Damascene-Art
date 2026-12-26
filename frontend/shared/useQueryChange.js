import { useCallback, useRef } from 'react';
import { buildRouteUrl } from './staffRouter.mjs';

/** The parts of the address that open something over the page: an order or a parcel, its customer, a product. */
const OPENERS = ['open', 'customer', 'product'];

/**
 * Changes the filters and the opened record in the address of a staff page. An opened record is a step of its own, so
 * the browser's Back closes it and the list stands as it was; going on to the next record, and a filter, are not (#404).
 *
 * @param routeState — from `resolveStaffRoute`
 * @param navigate, leave — from `useDraftNavigation`
 */
export default function useQueryChange({ routeState, basePath, navigate, leave }) {
  const steps = useRef([]);
  return useCallback((change = {}) => {
    if (routeState.status !== 'ok') return;
    const query = { ...routeState.query, ...change };
    const next = buildRouteUrl(basePath, routeState.route.slug, query);
    const last = steps.current.at(-1);
    if (last?.from === next && last.index === window.history.state?.staffIndex) {
      leave(() => {
        steps.current.pop();
        window.history.back();
      });
      return;
    }
    const opens = OPENERS.some((key) => query[key] && !routeState.query[key]);
    const from = window.location.pathname + window.location.search;
    navigate(next, { replace: !opens });
    if (opens) steps.current.push({ from, index: window.history.state?.staffIndex });
  }, [routeState, basePath, navigate, leave]);
}
