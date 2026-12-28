import { useEffect, useState } from 'react';
import { decoded } from '../lib/picture';

type Shown = { picture: string | null };
/** The first of some products whose photo is really there: an order keeps the address its photo had then, and the file can be gone. Undefined while it is looked for, null when there is none. */
export function usePicture<T extends Shown>(of: T[]): T | null | undefined {
  const key = of.map(({ picture }) => picture ?? '').join();
  const [found, setFound] = useState<{ key: string; at: number } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const [at, address] of key.split(',').entries()) {
        if (!address) continue;
        try { await decoded(address, 96); if (live) setFound({ key, at }); return; } catch { /* the next one */ }
      }
      if (live) setFound({ key, at: -1 });
    })();
    return () => { live = false; };
  }, [key]);
  return found?.key === key ? of[found.at] ?? null : undefined;
}
