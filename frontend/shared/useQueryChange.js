import { useCallback, useRef } from 'react';
import { buildRouteUrl, OPENERS } from './staffRouter.mjs';

/**
 * Changes the filters and the opened record in the address of a staff page. An opened record is a step of its own, so
 * the browser's Back closes it and the list stands as it was; going on to the next record, and a filter, are not (#404).
 * A link inside the page passes `{ step: true }`, and Back returns to where it was pressed.
 *
 * @param routeState — from `resolveStaffRoute`
 * @param navigate, back — from `useDraftNavigation`
 */
export default function useQueryChange({ routeState, basePath, navigate, back }) {
  const steps = useRef([]);
  return useCallback((change = {}, { step = false } = {}) => {
    if (routeState.status !== 'ok') return;
    const query = { ...routeState.query, ...change };
    const next = buildRouteUrl(basePath, routeState.route.slug, query);
    const last = steps.current.at(-1);
    if (last?.from === next && last.index === window.history.state?.staffIndex) {
      back(next, () => steps.current.pop());
      return;
    }
    const opens = OPENERS.some((key) => query[key] && !routeState.query[key]);
    const from = window.location.pathname + window.location.search;
    navigate(next, { replace: !opens && !step });
    if (opens) steps.current.push({ from, index: window.history.state?.staffIndex });
  }, [routeState, basePath, navigate, back]);
}
