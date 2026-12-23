import { useEffect, useRef } from 'react';

const DEFAULT_INTERVAL_MS = 30_000;

/**
 * Keeps an open financial workbench synchronized with external treasury movements
 * from other tabs or sessions without requiring manual Refresh.
 *
 * Scoped to the active component mount and session/role `scopeKey`: pauses while
 * the document is hidden, refetches immediately on tab visibility/focus return,
 * and cleans up all timers/listeners on unmount or scope change.
 */
export function useWorkbenchLiveRefresh({
  enabled = true,
  scopeKey = '',
  onRefresh,
  intervalMs = DEFAULT_INTERVAL_MS,
}) {
  const refreshRef = useRef(onRefresh);

  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!enabled || !scopeKey) return undefined;

    const triggerIfVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      refreshRef.current?.();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshRef.current?.();
      }
    };

    const handleFocus = () => {
      triggerIfVisible();
    };

    const timerId = window.setInterval(triggerIfVisible, intervalMs);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [enabled, scopeKey, intervalMs]);
}
