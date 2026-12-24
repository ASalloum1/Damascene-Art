import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { useLang } from '../lib/lang';

/** The photos at full size: one press goes closer to the point you pressed, the next goes back. */
export function usePictures(pictures: string[], name: string): [ReactNode, (index: number) => void] {
  const { t, dir } = useLang();
  const dialog = useRef<HTMLDialogElement>(null), image = useRef<HTMLImageElement>(null);
  const [at, setAt] = useState(0);
  const [close, setClose] = useState<{ x: number; y: number } | null>(null);
  const many = pictures.length > 1;
  const move = (by: number) => { setClose(null); setAt((now) => (now + by + pictures.length) % pictures.length); };
  const open = (index: number) => { setAt(index); setClose(null); dialog.current?.showModal(); };

  const spot = (event: { clientX: number; clientY: number; currentTarget: Element }) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.height) * 100 };
  };
  const press = (event: MouseEvent) => setClose((now) => (now ? null : event.detail === 0 ? { x: 50, y: 50 } : spot(event)));
  const follow = (event: PointerEvent) => { if (!close || !image.current) return; const { x, y } = spot(event); image.current.style.transformOrigin = `${x}% ${y}%`; };
  useEffect(() => { if (image.current) image.current.style.transformOrigin = close ? `${close.x}% ${close.y}%` : '50% 50%'; }, [close]);

  const [Before, After] = dir === 'rtl' ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];
  const keys = (event: React.KeyboardEvent) => {
    if (!many || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    move((event.key === 'ArrowRight' ? 1 : -1) * (dir === 'rtl' ? -1 : 1));
  };
  return [
    <dialog key="pictures" ref={dialog} className="pictures" aria-label={name} onKeyDown={keys} onClose={() => setClose(null)}>
      <button className="pictures-stage" data-close={close ? true : undefined} onClick={press} onPointerMove={follow} aria-label={close ? t('ابتعد', 'Step back') : t('اقترب', 'Go closer')}>
        <img ref={image} src={pictures[at]} alt={name} />
      </button>
      <div className="pictures-bar">
        {many && <button className="round" onClick={() => move(-1)} aria-label={t('الصورة السابقة', 'Previous picture')}><Before aria-hidden /></button>}
        {many && <span aria-live="polite"><bdi dir="ltr">{at + 1} / {pictures.length}</bdi></span>}
        {many && <button className="round" onClick={() => move(1)} aria-label={t('الصورة التالية', 'Next picture')}><After aria-hidden /></button>}
        <button className="round" onClick={() => dialog.current?.close()} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button>
      </div>
    </dialog>,
    open,
  ];
}
