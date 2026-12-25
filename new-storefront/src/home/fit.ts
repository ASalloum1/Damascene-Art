import { useLayoutEffect, useRef, useState } from 'react';

const FACE = '700 100px "Aref Ruqaa"';
let ink: CanvasRenderingContext2D | null = null;
/** How wide a line is for each pixel of its letters. */
const widthOf = (line: string) => { ink ??= document.createElement('canvas').getContext('2d')!; ink.font = FACE; return ink.measureText(line).width / 100; };

/** Every way to break the words into `count` lines. */
const breaks = (words: string[], count: number): string[][] => (count === 1 ? [[words.join(' ')]]
  : Array.from({ length: words.length - count + 1 }, (_, i) => breaks(words.slice(i + 1), count - 1).map((rest) => [words.slice(0, i + 1).join(' '), ...rest])).flat());

/** The lines in which a name can be written the largest, in a place of this width and at most this height. */
function largest(name: string, width: number, height: number, leading: number) {
  const words = name.split(/\s+/).filter(Boolean).slice(0, 6);
  let best = { lines: [name], size: 0 };
  for (let count = 1; count <= Math.min(3, words.length); count += 1) for (const lines of breaks(words, count)) {
    const size = Math.min(width / Math.max(...lines.map(widthOf)), height / (count * leading));
    if (size > best.size * (lines.length > best.lines.length ? 1.25 : 1)) best = { lines, size }; // another line must be worth its place
  }
  return best;
}

/** Writes a name as large as its wall allows: the size of its letters and where it breaks. `tall`: the part of the window it may take. */
export function useFit(name: string, tall: number) {
  const wall = useRef<HTMLHeadingElement>(null);
  const [fit, setFit] = useState<{ lines: string[]; size: number } | null>(null);
  useLayoutEffect(() => {
    const box = wall.current;
    if (!box) return;
    let live = true;
    const leading = parseFloat(getComputedStyle(box).lineHeight) / parseFloat(getComputedStyle(box).fontSize);
    const measure = () => {
      if (!live) return;
      const height = Math.min(520, Math.max(130, innerHeight * tall)), next = largest(name, box.clientWidth * 0.985, height, leading);
      setFit((now) => (now && Math.abs(now.size - next.size) < 0.5 && now.lines.join() === next.lines.join() ? now : next));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    // Its letters can still be on their way.
    void document.fonts.load(FACE, name).then(measure, measure);
    return () => { live = false; watch.disconnect(); };
  }, [name, tall]);
  return { wall, fit };
}
