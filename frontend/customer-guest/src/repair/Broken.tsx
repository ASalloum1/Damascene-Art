import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { calm, whenSeen } from '../lib/near';
import { carvingOf } from '../parts/relief';

type Props = {
  src: string; alt: string;
  /** Without it the picture says its own, once it is here. */
  ratio?: number;
  /** The broken place, as an address of a picture that is opaque there. */
  place?: string | null;
  /** The place takes its colour once, when it comes into sight: where it lies, as parts of the width. */
  fills?: [number, number];
  /** Shown close: how much larger, and around which point (parts of the width and the height). */
  close?: { by: number; x: number; y: number } | null;
  eager?: boolean; className?: string;
};

/** A photo of a box in which the broken place is only carved in the plaster of the wall, worked out from the photo itself. */
export function Broken({ src, alt, ratio: given, place, fills, close, eager, className = '' }: Props) {
  const [own, setOwn] = useState(0.8), ratio = given ?? own;
  const canvas = useRef<HTMLCanvasElement>(null), hole = useRef<HTMLSpanElement>(null), box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!place) return;
    let live = true;
    carvingOf({ src, ratio, dark: false, wide: 960 }).then((made) => {
      const to = canvas.current;
      if (!live || !to) return;
      to.width = made.width; to.height = made.height; to.getContext('2d')!.drawImage(made, 0, 0);
    }, (error: unknown) => console.warn('Broken: no carving', error));
    return () => { live = false; };
  }, [src, ratio, place]);
  const [from, to] = fills ?? [];
  useEffect(() => {
    if (from === undefined || to === undefined || !place) return;
    let filling: Animation | undefined;
    const stop = whenSeen(box.current!, () => {
      // From the side where reading starts, as everywhere on this wall.
      const rtl = document.documentElement.dir === 'rtl', cut = (at: number) => (rtl ? `inset(0 ${(1 - at) * 100}% 0 0)` : `inset(0 0 0 ${at * 100}%)`);
      filling = hole.current?.animate([{ clipPath: cut(rtl ? to : from) }, { clipPath: cut(rtl ? from : to) }], { duration: calm() ? 0 : 1500, delay: calm() ? 0 : 900, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'both' });
    });
    return () => { stop(); filling?.cancel(); };
  }, [from, to, place]);
  return (
    <span ref={box} className={`rp-pic ${className}`} style={{ '--ratio': ratio } as CSSProperties} {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}>
      <span className="rp-pic-in" style={close ? { transform: `scale(${close.by})`, transformOrigin: `${close.x * 100}% ${close.y * 100}%` } : undefined}>
        <img src={src} alt="" loading={eager ? 'eager' : 'lazy'} onLoad={given ? undefined : ({ currentTarget: { naturalWidth, naturalHeight } }) => setOwn(naturalWidth / naturalHeight)} />
        {place && <span className="rp-hole" ref={hole}><span style={{ maskImage: `url("${place}")`, WebkitMaskImage: `url("${place}")` }}><canvas ref={canvas} aria-hidden="true" /></span></span>}
      </span>
    </span>
  );
}
