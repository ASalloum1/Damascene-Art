import { useEffect, useState } from 'react';

/** The time since `since`, or since this is on the page, as 0:12. It shows that the work goes on, also where nothing on the page may move. */
export function Clock({ since, className }: { since?: number; className?: string }) {
  const [opened] = useState(Date.now), [now, setNow] = useState(opened), seconds = Math.max(0, Math.floor((now - (since ?? opened)) / 1000));
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return <bdi className={className} dir="ltr" aria-hidden>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</bdi>;
}
