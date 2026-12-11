// PROTOTYPE ONLY (#252). True once `active` has stayed true for `ms`: the variants use it to
// say a search, reply or generation is taking longer than usual. Real UI logic, kept by
// the chosen variant; `?state=slow` only forces it.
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
