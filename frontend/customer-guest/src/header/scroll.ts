import { useEffect, useState } from 'react';

/** Whether the page has been scrolled past `from` pixels. */
export function useScrolled(from: number) {
  const [past, setPast] = useState(() => scrollY > from);
  useEffect(() => {
    const look = () => setPast(scrollY > from);
    look();
    addEventListener('scroll', look, { passive: true });
    return () => removeEventListener('scroll', look);
  }, [from]);
  return past;
}

/** Whether somebody is reading on, downwards. Upwards, at the top, or after the second function is called, it is false. */
export function useReadingOn(after: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let last = scrollY;
    const look = () => {
      const now = scrollY, by = now - last;
      if (now <= after) setOn(false);
      else if (Math.abs(by) < 8) return;
      else setOn(by > 0);
      last = now;
    };
    addEventListener('scroll', look, { passive: true });
    return () => removeEventListener('scroll', look);
  }, [after]);
  return [on, () => setOn(false)] as const;
}
