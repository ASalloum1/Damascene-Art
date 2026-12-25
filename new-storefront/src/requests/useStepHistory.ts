import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { useBlocker } from 'react-router';

// The steps of a form that keeps one address, as entries of the browser's history: Back goes one step back and Forward
// one step on, while the form stays and keeps what was typed. Each entry holds its step and how many of the form's
// entries lie below it, beside what the router put on it. To the router they are all the same place.
type Mark = { formStep?: number; formBelow?: number };
const read = () => { const { formStep, formBelow = 0 } = (history.state ?? {}) as Mark; return { step: formStep, below: formBelow }; };
const write = (how: 'pushState' | 'replaceState', formStep: number, formBelow: number) => history[how]({ ...history.state, formStep, formBelow }, '');

/**
 * `onTravel(step)` runs when the customer presses Back or Forward onto one of the form's steps. It shows what it can
 * and gives the step the form is on afterwards; when that is another step, the history follows it.
 */
export function useStepHistory(firstStep: number, onTravel: (step: number) => number) {
  // What to do when a move this hook asked for arrives: a move is not finished when history.go() returns.
  const arrival = useRef<(() => void) | null>(null);

  /** The form is on its first screen again, with none of its entries below. `then` comes after the router, which puts the scrolling back to where it was. */
  const restart = useCallback((step: number, then?: () => void) => {
    const settle = () => { write('replaceState', step, 0); then?.(); };
    const { below } = read();
    if (!below) settle();
    else if (!arrival.current) { arrival.current = settle; history.go(-below); }
  }, []);

  /** One step on. */
  const push = useCallback((step: number) => write('pushState', step, read().below + 1), []);

  /** `count` steps back to `step`, then `show`. */
  const back = useCallback((count: number, step: number, show: () => void) => {
    if (arrival.current) return;
    // The form opened on a later step, so nothing lies below it.
    if (read().below < count) { write('replaceState', step, 0); show(); return; }
    arrival.current = show;
    history.go(-count);
  }, []);

  const travel = useEffectEvent(() => {
    const arrived = arrival.current;
    arrival.current = null;
    if (arrived) { arrived(); return; }
    const { step } = read();
    if (step === undefined) return; // another page
    const shown = onTravel(step);
    if (shown === step) return;
    arrival.current = () => {};
    history.go(shown - step);
  });
  const open = useEffectEvent(() => restart(firstStep));

  useEffect(() => {
    open(); // after a reload, or Back from another page, the entries of the earlier visit are still there
    const onPop = () => travel();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // A link to the form that is open: it stays on its step, and its steps stay the last ones in the history.
  const again = useBlocker(({ currentLocation, nextLocation, historyAction }) => historyAction !== 'POP' && nextLocation.pathname === currentLocation.pathname && !nextLocation.search);
  useEffect(() => { if (again.state === 'blocked') again.reset(); }, [again]);

  return { restart, push, back };
}
