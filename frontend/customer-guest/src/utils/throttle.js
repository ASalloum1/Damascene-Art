// Visible countdown throttle for the Generate button.
//
// Per scene-generation-integration.md §7 (wiring checklist, item 6) the
// frontend must throttle the generate action to at most one request every
// 5 seconds. The 429 response from the server is the safety net, not the
// UX. This hook drives a small countdown the user can see ("انتظر Ns") so
// the throttle never feels like an unexplained dead button.
//
// Usage:
//   const { remaining, isThrottled, start } = useGenerateThrottle(5);
//   ...
//   <button disabled={isThrottled} onClick={() => { doWork(); start(); }}>
//     {isThrottled ? `انتظر ${remaining}s` : 'توليد'}
//   </button>

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * @param {number} seconds  Throttle duration in whole seconds. Default 5.
 * @returns {{
 *   remaining: number,
 *   isThrottled: boolean,
 *   start: () => void,
 *   reset: () => void,
 * }}
 */
export function useGenerateThrottle(seconds = 5) {
  const [remaining, setRemaining] = useState(0);
  const intervalRef = useRef(null);

  const clearTimer = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    clearTimer();
    setRemaining(seconds);
    intervalRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clearTimer();
          return 0;
        }
        return r - 1;
      });
    }, 1000);
  }, [seconds, clearTimer]);

  const reset = useCallback(() => {
    clearTimer();
    setRemaining(0);
  }, [clearTimer]);

  // Defensive cleanup — if the hosting component unmounts mid-countdown
  // the interval would otherwise leak and try to set state on a dead
  // component.
  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  return {
    remaining,
    isThrottled: remaining > 0,
    start,
    reset,
  };
}

export default useGenerateThrottle;
