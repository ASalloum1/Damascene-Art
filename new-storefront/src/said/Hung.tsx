import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { Review } from '../lib/api';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { calm, whenNear } from '../lib/near';
import { Stars, StoreReply } from '../parts/Stars';
import '../styles/hung.css';
import { rowsOf, stringThrough } from './string';

/** Where the spring of the peg holds the string, from the upper edge of its sheet. */
const GRIP = 5;
/** Longer words than these stand in the letters of the text, not of the headings. */
const SHORT = 64;
/** The Arabic letters of the headings are drawn smaller than the Latin ones. */
const arabic = (text: string) => /[\u0600-\u06ff]/.test(text) || undefined;

/** The words of customers about the store: each on a sheet of handmade paper that hangs with a wooden peg from a string across the page. */
export function Hung({ reviews }: { reviews: Review[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [string, setString] = useState('');
  const [near, setNear] = useState(false);

  // Every line of sheets has its own string, through its own pegs.
  useLayoutEffect(() => {
    const wall = box.current!, sheets = [...wall.querySelectorAll<HTMLElement>('.hw-one')];
    const fit = () => {
      const left = -wall.getBoundingClientRect().left, right = left + document.documentElement.clientWidth;
      const rows = rowsOf(sheets.map((one) => ({ x: one.offsetLeft + one.offsetWidth / 2, y: one.offsetTop + GRIP })));
      setString(rows.map((row) => stringThrough(row, left, right)).join(''));
      rows.flatMap((row) => row.map((_, place) => place)).forEach((place, i) => sheets[i].style.setProperty('--turn', String(place)));
    };
    const watch = new ResizeObserver(fit);
    for (const one of [wall, ...sheets]) watch.observe(one);
    fit();
    return () => watch.disconnect();
  }, [reviews]);
  // The page is short until its products are here: near counts from the first scroll.
  useEffect(() => whenNear(box.current!, () => setNear(true)), []);

  return (
    <div ref={box} className="hw" data-near={near || undefined}>
      <svg className="hw-string" aria-hidden="true">{['shade', 'edge', 'body', 'twist', 'light'].map((part) => <path key={part} className={`hw-${part}`} d={string} />)}</svg>
      <ul>{reviews.map((one, i) => <Sheet key={`${one.author}${one.submitted_at}${i}`} review={one} place={i} />)}</ul>
    </div>
  );
}

/** The hand of the mouse touches a sheet: it gives way a little and comes back. */
function sway({ currentTarget: sheet, pointerType, movementX }: PointerEvent<HTMLElement>) {
  if (pointerType !== 'mouse' || calm() || sheet.getAnimations().length) return;
  const away = movementX > 0 ? -1 : 1;
  sheet.animate([0, 1.2, -0.7, 0.3, 0].map((turn) => ({ transform: `rotate(${turn * away}deg)`, easing: 'ease-in-out' })), 1700);
}

function Sheet({ review: { rating, text, author, submitted_at: day, reply }, place }: { review: Review; place: number }) {
  const { t, lang } = useLang();
  const peg = useRef<HTMLSpanElement>(null);
  // It comes down once, when its peg comes into sight. Without motion it hangs there from the start.
  const [state, setState] = useState<'waits' | 'comes' | 'hangs'>(() => (calm() ? 'hangs' : 'waits'));
  const waits = state === 'waits';
  useEffect(() => (waits ? whenNear(peg.current!, () => setState('comes'), '0px 0px -14% 0px') : undefined), [waits]);
  const words = text!.trim(), name = author ?? t('عميل', 'A customer');
  return (
    <li className="hw-one" data-long={words.length > SHORT || undefined} data-state={state} style={{ '--cut': `${-137 * place}px`, '--cloud': `${-190 * place}px ${-85 * place}px` } as CSSProperties}>
      <div className="hw-swing" onPointerEnter={sway} onAnimationEnd={(event) => { if (event.target === event.currentTarget) setState('hangs'); }}>
        <span className="hw-paper" aria-hidden="true"><span /></span>
        <span ref={peg} className="hw-peg" aria-hidden="true" />
        <Stars value={rating} />
        <p className="hw-words" data-arabic={arabic(words)} dir="auto">{words}</p>
        <p className="hw-who"><strong data-arabic={arabic(name)}><bdi>{name}</bdi></strong> {day && <time dateTime={day}>{dayOf(day, lang)}</time>}</p>
        <StoreReply reply={reply} />
      </div>
    </li>
  );
}
