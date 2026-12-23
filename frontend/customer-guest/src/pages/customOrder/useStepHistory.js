import { useCallback, useEffect, useEffectEvent, useRef } from 'react';

// The steps of a form that keeps one address, as entries of the browser's history (#179): Back goes
// one step back and Forward one step on, while the form stays mounted and keeps what was typed.
// Each entry holds its step and how many of the form's entries lie below it. The state App.jsx puts
// on an entry is kept beside them.

const read = () => ({ step: window.history.state?.formStep, below: window.history.state?.formBelow ?? 0 });
const write = (method, step, below) => window.history[method]({ ...window.history.state, formStep: step, formBelow: below }, '');

/**
 * `onTravel(step)` runs when the customer presses Back or Forward onto one of the form's steps. It shows
 * what it can and returns the step the form is on afterwards; when that is another step, the history
 * follows it.
 */
export function useStepHistory(firstStep, onTravel) {
  // What to do when a move this hook asked for arrives: a move is not finished when history.go() returns.
  const arrival = useRef(null);

  /** The form is on its first screen again, with none of its entries below. */
  const restart = useCallback((step) => {
    const settle = () => write('replaceState', step, 0);
    const { below } = read();
    if (!below) settle();
    else if (!arrival.current) {
      arrival.current = settle;
      window.history.go(-below);
    }
  }, []);

  /** One step on. */
  const push = useCallback((step) => write('pushState', step, read().below + 1), []);

  /** `count` steps back to `step`, then `show`. */
  const back = useCallback((count, step, show) => {
    if (arrival.current) return;
    if (read().below < count) {
      // The form opened on a later step, so nothing lies below it.
      write('replaceState', step, 0);
      show();
      return;
    }
    arrival.current = show;
    window.history.go(-count);
  }, []);

  const travel = useEffectEvent(() => {
    const arrived = arrival.current;
    arrival.current = null;
    if (arrived) {
      arrived();
      return;
    }
    const { step } = read();
    if (step === undefined) return; // Another page.
    const shown = onTravel(step);
    if (shown === step) return;
    arrival.current = () => {};
    window.history.go(shown - step);
  });

  useEffect(() => {
    // After a reload, or Back from another page, the entries of the earlier visit are still there.
    restart(firstStep);
    const onPopState = () => travel();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // Only the step the form opened on counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { restart, push, back };
}
