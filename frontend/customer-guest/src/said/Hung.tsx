import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { Review } from '../lib/api';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { calm, whenNear, whenSeen } from '../lib/near';
import { Stars, StoreReply } from '../parts/Stars';
import '../styles/hung.css';
import { rowsOf, stringThrough, type End, type Peg } from './string';

/** Where the spring of the peg holds the string, from the upper edge of its sheet. */
const GRIP = 5;
/** Longer words than these stand in the letters of the text, not of the headings. */
const SHORT = 64;
/** The Arabic letters of the headings are drawn smaller than the Latin ones. */
const arabic = (text: string) => /[\u0600-\u06ff]/.test(text) || undefined;

/** From this width on the marks of a product stand beside its reviews (`.reviews` in pages.css). */
const MARKS_BESIDE = '(min-width: 901px)';

/** One sheet stays the same sheet when others come or leave, so it does not come down again. */
function keysOf(reviews: Review[]) {
  const same = new Map<string, number>();
  return reviews.map(({ author, submitted_at: day, rating, text }) => {
    const key = [author, day, rating, text].join('|'), before = same.get(key) ?? 0;
    same.set(key, before + 1);
    return `${key}|${before}`;
  });
}

/**
 * The words of customers: each on a sheet of handmade paper that hangs with a wooden peg from a string. The strings go across the
 * whole page. With `besideMarks` they end at a brass pin where the marks of the product stand beside the list.
 */
export function Hung({ reviews, besideMarks = false }: { reviews: Review[]; besideMarks?: boolean }) {
  const { lang } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const [strings, setStrings] = useState<{ path: string; pins: Peg[] }>({ path: '', pins: [] });
  const [near, setNear] = useState(false);

  // Every line of sheets has its own string, through its own pegs.
  useLayoutEffect(() => {
    const wall = box.current!, sheets = [...wall.querySelectorAll<HTMLElement>('.hw-one')];
    const fit = () => {
      const { left: before, width } = wall.getBoundingClientRect();
      let left: End = { x: -before, above: 30 }, right: End = { x: document.documentElement.clientWidth - before, above: 44 }, pin: End | null = null;
      if (besideMarks && matchMedia(MARKS_BESIDE).matches) {
        if (lang === 'ar') pin = right = { x: width + 26, above: 16 }; else pin = left = { x: -26, above: 16 };
      }
      const rows = rowsOf(sheets.map((one) => ({ x: one.offsetLeft + one.offsetWidth / 2, y: one.offsetTop + GRIP })));
      const path = rows.map((row) => stringThrough(row, left, right)).join('');
      const pins = pin ? rows.map((row) => ({ x: pin.x, y: row.reduce((beside, peg) => (Math.abs(peg.x - pin.x) < Math.abs(beside.x - pin.x) ? peg : beside)).y - pin.above })) : [];
      setStrings((was) => (was.path === path ? was : { path, pins }));
      rows.flatMap((row) => row.map((_, place) => place)).forEach((place, i) => sheets[i].style.setProperty('--turn', String(place)));
    };
    const watch = new ResizeObserver(fit);
    for (const one of [wall, ...sheets]) watch.observe(one);
    fit();
    return () => watch.disconnect();
  }, [reviews, besideMarks, lang]);
  // The page is short until its products are here: near counts from the first scroll.
  useEffect(() => whenNear(box.current!, () => setNear(true)), []);

  const keys = keysOf(reviews);
  return (
    <div ref={box} className="hw" data-near={near || undefined} data-beside={besideMarks || undefined}>
      <svg className="hw-string" aria-hidden="true">{['shade', 'edge', 'body', 'twist', 'light'].map((part) => <path key={part} className={`hw-${part}`} d={strings.path} />)}</svg>
      {strings.pins.map(({ x, y }, i) => <span key={i} className="hw-pin" aria-hidden="true" style={{ left: x, top: y }} />)}
      <ul>{reviews.map((one, i) => <Sheet key={keys[i]} review={one} place={i} near={near} />)}</ul>
    </div>
  );
}

/** The hand of the mouse touches a sheet: it gives way a little and comes back. */
function sway({ currentTarget: sheet, pointerType, movementX }: PointerEvent<HTMLElement>) {
  if (pointerType !== 'mouse' || calm() || sheet.getAnimations().length) return;
  const away = movementX > 0 ? -1 : 1;
  sheet.animate([0, 1.2, -0.7, 0.3, 0].map((turn) => ({ transform: `rotate(${turn * away}deg)`, easing: 'ease-in-out' })), 1700);
}

function Sheet({ review: { rating, text, author, submitted_at: day, reply }, place, near }: { review: Review; place: number; near: boolean }) {
  const { t, lang } = useLang();
  const peg = useRef<HTMLSpanElement>(null);
  // It comes down once, when its peg comes into sight. Without motion it hangs there from the start.
  const [state, setState] = useState<'waits' | 'comes' | 'hangs'>(() => (calm() ? 'hangs' : 'waits'));
  const waits = state === 'waits' && near;
  useEffect(() => (waits ? whenSeen(peg.current!, () => setState('comes'), { margin: '0px 0px -14% 0px' }) : undefined), [waits]);
  const words = text?.trim() ?? '', name = author ?? t('عميل', 'A customer');
  return (
    <li className="hw-one" data-long={words.length > SHORT || undefined} data-short={!words || undefined} data-state={state} style={{ '--cut': `${-137 * place}px`, '--cloud': `${-190 * place}px ${-85 * place}px` } as CSSProperties}>
      <div className="hw-swing" onPointerEnter={sway} onAnimationEnd={(event) => { if (event.target === event.currentTarget) setState('hangs'); }}>
        <span className="hw-paper" aria-hidden="true"><span /></span>
        <span ref={peg} className="hw-peg" aria-hidden="true" />
        <Stars value={rating} />
        {words && <p className="hw-words" data-arabic={arabic(words)} dir="auto">{words}</p>}
        <p className="hw-who"><strong data-arabic={arabic(name)}><bdi>{name}</bdi></strong> {day && <time dateTime={day}>{dayOf(day, lang)}</time>}</p>
        <StoreReply reply={reply} />
      </div>
    </li>
  );
}
