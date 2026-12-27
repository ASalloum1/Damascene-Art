import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { useLang } from '../lib/lang';
import { calm } from '../lib/near';
import { photoAt } from '../lib/picture';

// Turning the photos of a product with a finger, as agreed in #341 and #342. The browser keeps the rest: `touch-action` in
// styles/pages.css leaves it the way up and down the page, two fingers, and a finger that begins at the edge of the screen (Back).

/** A finger that moves less than this is still pressing. Browsers draw the line about here too. */
const PRESS = 10;
/** The least way across that turns, and the room between two photos. */
const TURN = 36, GAP = 16;

/** Where a finger goes: across the photos, or up and down the page. Null while it may still be a press. */
export const wayOf = (dx: number, dy: number) => (Math.hypot(dx, dy) < PRESS ? null : Math.abs(dx) > Math.abs(dy) ? 'across' : 'page');
/** What a finger asked for when it leaves: the next photo (1), the one before (-1), or none (0). In Arabic the next one comes from the left, so the finger goes to the right. */
export const turnOf = (dx: number, dy: number, rtl: boolean) => (Math.abs(dx) < TURN || Math.abs(dx) <= Math.abs(dy) ? 0 : (dx > 0) === rtl ? 1 : -1);
/** After the last photo comes the first one again. */
export const turned = (at: number, by: number, count: number) => (at + by + count) % count;

/** The small copy of a product's photo stands under the large one, which can still be on its way. Other photos have no copy. */
export const copyUnder = (address: string): CSSProperties | undefined => { const small = photoAt(address, 480); return small === address ? undefined : { backgroundImage: `url("${small}")` }; };

/** Moves something else with the finger, by the way it went since it began to move. */
type Drag = (dx: number, dy: number) => void;
type Pull = { id: number; x: number; y: number; step: number; from: number; offset: number; began: { dx: number; dy: number } | null; drag: Drag | null };

/**
 * `<button {...on}><span className="slides" {...frame}><span ref={track}>` and in it an image for each of the `slides`. While a finger pulls, the photo follows it and the
 * one beside it comes in; when the finger leaves, they settle. With reduced motion the photo only changes. A mouse does nothing here.
 * `grab` is asked when a finger lands: when it answers, the finger moves that and turns nothing.
 */
export function useSwipe(count: number, at: number, turn: (by: number) => void, grab?: () => Drag | null) {
  const rtl = useLang().dir === 'rtl';
  const track = useRef<HTMLSpanElement>(null), pull = useRef<Pull | null>(null), settling = useRef<Animation | null>(null), swiped = useRef(false);
  /** The photo beside the one that is shown: on its right (1) or on its left (-1), so many pixels away. */
  const [beside, setBeside] = useState<{ side: 1 | -1; step: number } | null>(null);

  // `touch-action` alone is not enough: Chrome then drops a press that comes shortly after two swipes.
  useEffect(() => {
    const stands = track.current?.parentElement;
    if (!stands) return;
    const keep = (event: TouchEvent) => { if (pull.current?.began && event.cancelable) event.preventDefault(); };
    stands.addEventListener('touchmove', keep, { passive: false });
    return () => stands.removeEventListener('touchmove', keep);
  }, [count]);
  // On a page that is enlarged with two fingers, one finger moves the page.
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const look = () => { track.current?.parentElement?.toggleAttribute('data-zoomed', view.scale > 1.01); };
    view.addEventListener('resize', look);
    return () => view.removeEventListener('resize', look);
  }, []);

  const show = (offset: number, step: number) => { const side = offset < 0 ? 1 : -1; setBeside((now) => (!offset || (now?.side === side && now.step === step) ? now : { side, step })); };
  const settle = (offset: number, step: number) => {
    const node = track.current;
    if (!node) return;
    node.style.transform = '';
    if (!offset) { setBeside(null); return; }
    show(offset, step);
    const run = node.animate([{ transform: `translateX(${offset}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    settling.current = run;
    run.onfinish = () => { settling.current = null; setBeside(null); };
  };
  /** Stops the photo where it is, and says where that is. */
  const hold = () => {
    const node = track.current!, run = settling.current;
    if (!run) return 0;
    const offset = new DOMMatrix(getComputedStyle(node).transform).m41;
    settling.current = null;
    run.cancel();
    node.style.transform = `translateX(${offset}px)`;
    return offset;
  };
  const letGo = () => { const one = pull.current; pull.current = null; if (one && !one.drag) settle(one.offset, one.step); };

  const on = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.isPrimary) swiped.current = false;
      const node = track.current, stands = node?.parentElement;
      if (event.pointerType !== 'touch' || !stands) return;
      if (!event.isPrimary) { letGo(); return; }
      if (!stands.contains(event.target as Node) || stands.hasAttribute('data-zoomed')) return;
      const drag = grab?.() ?? null;
      if (!drag && count < 2) return;
      const from = drag ? 0 : hold();
      pull.current = { id: event.pointerId, x: event.clientX, y: event.clientY, step: stands.offsetWidth + GAP, from, offset: from, began: null, drag };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const one = pull.current;
      if (!one || one.id !== event.pointerId) return;
      const dx = event.clientX - one.x, dy = event.clientY - one.y;
      if (!one.began) {
        const way = wayOf(dx, dy);
        if (!way) return;
        if (way === 'page' && !one.drag) { letGo(); return; }
        one.began = { dx, dy };
        swiped.current = true;
        event.currentTarget.setPointerCapture(event.pointerId); // the photo under the finger can leave the page before the finger does
      }
      if (one.drag) { one.drag(dx - one.began.dx, dy - one.began.dy); return; }
      if (calm()) return;
      one.offset = Math.max(-one.step, Math.min(one.step, one.from + dx - one.began.dx));
      track.current!.style.transform = `translateX(${one.offset}px)`;
      show(one.offset, one.step);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const one = pull.current;
      if (!one || one.id !== event.pointerId) return;
      const dx = event.clientX - one.x, by = one.began && !one.drag ? turnOf(dx, event.clientY - one.y, rtl) : 0;
      if (by) {
        // The photo that comes in is the shown one from now on, and stands where the finger left it.
        if (!calm()) one.offset -= Math.sign(dx) * one.step;
        turn(by);
      }
      letGo();
    },
    onPointerCancel: letGo,
    /** A swipe is no press. Browsers seldom send a click after one, but they may. */
    onClickCapture(event: MouseEvent) { if (swiped.current && event.detail > 0) event.stopPropagation(); swiped.current = false; },
  };
  const slides: { index: number; style?: CSSProperties }[] = [{ index: at }];
  if (beside && count > 1) slides.push({ index: turned(at, rtl ? -beside.side : beside.side, count), style: { translate: `${beside.side * beside.step}px` } });
  return { track, frame: { 'data-many': count > 1 || undefined, 'data-moving': beside ? true : undefined }, slides, on };
}
