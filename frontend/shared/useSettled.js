import { useEffect, useState } from 'react';

const TYPING_PAUSE = 250;

/** The value once nobody has changed it for a moment: a list that the server searches asks once for a typed word. */
export default function useSettled(value) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const pause = setTimeout(() => setSettled(value), TYPING_PAUSE);
    return () => clearTimeout(pause);
  }, [value]);
  return settled;
}
