import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * Draws a paper only while the page prints, from its button or from the browser's own command.
 *
 * @returns {[boolean, function]} whether the paper stands, and `print`
 */
export function usePrintedPaper() {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  // The charts need a moment to be laid out before the printer looks.
  const print = useCallback(() => {
    setPrinting(true);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  }, []);
  return [printing, print];
}
