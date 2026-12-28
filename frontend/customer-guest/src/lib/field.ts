import { useEffect, useRef, useState } from 'react';

/**
 * A field whose value lives in the address. Typing reaches the address a moment later, so Back returns to the same
 * results, and an address changed from elsewhere (Back, a link, "show all") reaches the field.
 */
export function useAddressField(value: string, send: (value: string) => void, wait: number) {
  const [field, setField] = useState({ typed: value, sent: value, seen: value });
  if (value !== field.seen) setField({ typed: value === field.sent ? field.typed : value, sent: value, seen: value });
  const go = useRef(send);
  useEffect(() => { go.current = send; });
  const next = field.typed.trim();
  useEffect(() => {
    if (next === value) return;
    const later = setTimeout(() => { setField((now) => ({ ...now, sent: next })); go.current(next); }, wait);
    return () => clearTimeout(later);
  }, [next, value, wait]);
  return [field.typed, (typed: string) => setField((now) => ({ ...now, typed }))] as const;
}

/** What was typed as an amount, with digits 0-9 only: Arabic digits are turned into them, and signs and spaces leave. */
export const amountTyped = (text: string) => text
  .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
  .replace('٫', '.').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 9);
