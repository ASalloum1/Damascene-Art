// True once `active` has stayed true for `ms` (#252): visual search and the assistant use it to
// say a search or a reply is taking longer than usual.
import { useEffect, useState } from 'react';

export function useSlowFlag(active, ms) {
  const [slow, setSlow] = useState(false);
  // Reset during render when the work ends, so no frame shows a stale notice.
  if (!active && slow) setSlow(false);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(timer);
  }, [active, ms]);
  return active && slow;
}
