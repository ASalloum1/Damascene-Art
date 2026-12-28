import type { ReactNode } from 'react';

/** A sentence of the copy with something set apart in it, such as a name in its own direction. */
export function within(sentence: (value: string) => string, value: ReactNode): ReactNode {
  const [before, after] = sentence('\ufffc').split('\ufffc');
  return <>{before}{value}{after}</>;
}
