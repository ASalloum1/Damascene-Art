import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { whenSeen } from '../lib/near';
import { photoAt } from '../lib/picture';
import { useDark } from '../lib/theme';
import '../styles/relief.css';
import { carvingOf } from './relief';

/** How small the letters must be: by the length of the whole text, and by its longest word, which must stay in one line. */
const rootOf = (words: string) => Math.max(Math.sqrt(words.length), Math.max(...words.split(/\s+/).map((one) => one.length)) * 0.6).toFixed(2);

/**
 * A product carved in the wall, from its own photo. `shown` is the part that has its colour, from 0 (only the carving) to 1
 * (only the photo): it comes in from the side where reading starts, behind the cut edge of the shop. Without a photo, or when its file
 * is gone, `words` are carved there instead.
 */
export function Relief({ src, alt = '', words, shown = 0, ratio = 0.8, eager = false, small = false, className = '', children }: { src?: string | null; alt?: string; words?: string | null; shown?: number; ratio?: number; eager?: boolean; small?: boolean; className?: string; children?: ReactNode }) {
  const dark = useDark(), wide = small ? 480 : 960;
  const [whole, setWhole] = useState<string | null>(null); // the server has no smaller copy of this one
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<{ src: string; is: 'here' | 'gone' } | null>(null);
  const is = src ? (state?.src === src ? state.is : undefined) : 'gone';

  useEffect(() => {
    if (!src) return;
    let live = true;
    const stop = whenSeen(box.current!, () => {
      carvingOf({ src, ratio, dark, wide }).then((made) => {
        const to = canvas.current;
        if (!live || !to) return;
        to.width = made.width; to.height = made.height;
        to.getContext('2d')!.drawImage(made, 0, 0);
        setState({ src, is: 'here' });
      }, () => { if (live) setState({ src, is: 'gone' }); });
    }, { margin: '500px 0px' });
    return () => { live = false; stop(); };
  }, [src, ratio, dark, wide]);

  return (
    <div ref={box} className={`relief ${className}`} data-is={is} data-whole={shown >= 1 || undefined} style={{ '--ratio': ratio, '--shown': Math.min(1, Math.max(0, shown)) } as CSSProperties} role={alt && is !== 'gone' ? 'img' : undefined} aria-label={is !== 'gone' && alt ? alt : undefined}>
      {is !== 'gone' && <canvas ref={canvas} aria-hidden="true" />}
      {src && is !== 'gone' && <img src={whole === src ? src : photoAt(src, wide)} alt="" loading={eager ? 'eager' : 'lazy'} onError={() => { if (whole === src || photoAt(src, wide) === src) setState({ src, is: 'gone' }); else setWhole(src); }} />}
      {is === 'gone' && words && <p className="relief-words" style={{ '--root': rootOf(words) } as CSSProperties}><span className="carved" dir="auto">{words}</span></p>}
      {children}
    </div>
  );
}
