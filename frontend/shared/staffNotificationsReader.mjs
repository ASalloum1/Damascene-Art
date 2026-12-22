// The staff notifications read behind useStaffNotifications().refresh. The page-load read, the
// bell click and the `system-notifications-updated` event can overlap, so each new read aborts
// the one before it, and only the newest read sets the list, the loading flag and the error.
export function createNotificationsReader() {
  let latest = null;

  async function read({
    signal,
    loadNotifications,
    setNotifications,
    setLoading,
    setError,
    failureMessage,
    logContext,
  }) {
    latest?.abort();
    const controller = new AbortController();
    latest = controller;
    const stopWithCaller = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener('abort', stopWithCaller, { once: true });
    const isCurrent = () => latest === controller && !controller.signal.aborted;

    setLoading(true);
    setError('');
    try {
      const result = await loadNotifications(controller.signal);
      if (isCurrent()) {
        setNotifications(result?.notifications ?? []);
        setError('');
      }
    } catch (err) {
      if (isCurrent()) {
        setError(failureMessage);
        console.error(`${logContext}.refreshNotifications: failed to load notifications`, {
          status: err?.status,
          message: err?.message,
        });
      }
    } finally {
      signal?.removeEventListener('abort', stopWithCaller);
      if (isCurrent()) setLoading(false);
    }
  }

  // Cancels whichever read is still running (the hook calls it on unmount).
  function abort() {
    latest?.abort();
  }

  return { read, abort };
}
