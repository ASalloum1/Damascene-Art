import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { useLang } from '../lib/lang';
import { copyUnder, turned, useSwipe } from './swipe';

/** How much larger a photo is when the customer goes closer. */
const CLOSER = 2.4;
const part = (percent: number) => Math.max(0, Math.min(100, percent));

/** The photos at full size: one press goes closer to the point you pressed, the next goes back. `onLeave` learns which photo was the last one. */
export function usePictures(pictures: string[], name: string, onLeave?: (index: number) => void): [ReactNode, (index: number) => void] {
  const { t, dir } = useLang();
  const dialog = useRef<HTMLDialogElement>(null), image = useRef<HTMLImageElement>(null);
  const [at, setAt] = useState(0);
  const [close, setClose] = useState<{ x: number; y: number } | null>(null);
  const many = pictures.length > 1;
  const move = (by: number) => { setClose(null); setAt((now) => turned(now, by, pictures.length)); };
  const open = (index: number) => { setAt(index); setClose(null); dialog.current?.showModal(); };

  const spot = (event: { clientX: number; clientY: number; currentTarget: Element }) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.height) * 100 };
  };
  const press = (event: MouseEvent) => setClose(close ? null : event.detail === 0 ? { x: 50, y: 50 } : spot(event));
  /** The point that stays where it is while the photo is larger, in percent of the stage. */
  const point = useRef({ x: 50, y: 50 });
  const aim = (x: number, y: number) => { point.current = { x, y }; if (image.current) image.current.style.transformOrigin = `${x}% ${y}%`; };
  const follow = (event: PointerEvent) => { if (!close || event.pointerType === 'touch') return; const { x, y } = spot(event); aim(x, y); };
  useEffect(() => aim(close?.x ?? 50, close?.y ?? 50), [close]);
  // Closer, the photo goes with the finger.
  const grab = () => {
    const box = image.current, { x, y } = point.current;
    return close && box ? (dx: number, dy: number) => aim(part(x - (dx / box.offsetWidth / (CLOSER - 1)) * 100), part(y - (dy / box.offsetHeight / (CLOSER - 1)) * 100)) : null;
  };
  const { track, frame, slides, on } = useSwipe(pictures.length, at, move, grab);

  const [Before, After] = dir === 'rtl' ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];
  const keys = (event: React.KeyboardEvent) => {
    const to = { ArrowRight: dir === 'rtl' ? -1 : 1, ArrowLeft: dir === 'rtl' ? 1 : -1, Home: -at, End: pictures.length - 1 - at }[event.key];
    if (many && to) move(to);
  };
  return [
    <dialog key="pictures" ref={dialog} className="pictures" aria-label={name} onKeyDown={keys} onClose={() => { setClose(null); onLeave?.(at); }}>
      <button className="pictures-stage" data-close={close ? true : undefined} style={{ '--closer': CLOSER } as CSSProperties} {...on} onClick={press} onPointerMove={(event) => { follow(event); on.onPointerMove(event); }} aria-label={close ? t('ابتعد', 'Step back') : t('اقترب', 'Go closer')}>
        <span className="slides" {...frame}><span ref={track}>
          {pictures.length > 0 && slides.map(({ index, style }) => <img key={`${index} ${pictures[index]}`} ref={index === at ? image : undefined} src={pictures[index]} alt={index === at ? name : ''} style={{ ...(many && copyUnder(pictures[index])), ...style }} />)}
        </span></span>
      </button>
      <div className="pictures-bar">
        {many && <button className="round" onClick={() => move(-1)} aria-label={t('الصورة السابقة', 'Previous picture')}><Before aria-hidden /></button>}
        {many && <span aria-live="polite"><bdi dir="ltr">{at + 1} / {pictures.length}</bdi></span>}
        {many && <button className="round" onClick={() => move(1)} aria-label={t('الصورة التالية', 'Next picture')}><After aria-hidden /></button>}
        <button className="icon close-x" onClick={() => dialog.current?.close()} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button>
      </div>
    </dialog>,
    open,
  ];
}
