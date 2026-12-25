import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router';
import type { Piece } from '../lib/api';
import { useLang } from '../lib/lang';
import { calm, whenNear, whenSeen } from '../lib/near';
import { nextFrame, oneAtATime } from '../lib/programs';
import { useDark } from '../lib/theme';
import { PieceLine } from '../parts/PieceLine';
import type { BoxData, Shade, ShellScene } from './shell/engine';

const load = (src: string) => new Promise<HTMLImageElement>((done, fail) => { const image = new Image(); image.onload = () => done(image); image.onerror = fail; image.src = src; });

/** The letters the shell fills, in the font of the headings, and the space they need around them on the small canvas, in letter sizes. */
const FACE = { font: (size: number) => `700 ${size}px "Aref Ruqaa"`, beside: 0.5, height: 1.9, above: 1.25, grain: 90 };

const density = () => Math.min(devicePixelRatio || 1, 2);

/** Where the shell is: 0 = all of it in the word, 1 = all of it back in the wood. */
type Move = { to: number; seconds: number; wait?: number };
const OPENING: Move[] = [{ to: 1, seconds: 0.01, wait: 0.7 }, { to: 0, seconds: 2.1, wait: 1.3 }, { to: 1, seconds: 3.4 }];

function ShellStage({ hero, word, box }: { hero: RefObject<HTMLElement | null>; word: RefObject<HTMLElement | null>; box: RefObject<HTMLImageElement | null> }) {
  const { t, lang } = useLang(), dark = useDark();
  const canvas = useRef<HTMLCanvasElement>(null), scene = useRef<ShellScene>(null), slider = useRef<HTMLInputElement>(null);
  const moves = useRef<Move[]>([]), wait = useRef(0), measure = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false), [step, setStep] = useState(2);

  const show = (value: number) => {
    if (slider.current) { slider.current.value = String(Math.round(value * 1000)); slider.current.style.setProperty('--at', `${value * 100}%`); }
    setStep(value < 0.12 ? 0 : value < 0.97 ? 1 : 2);
  };

  useEffect(() => {
    const section = hero.current, sheet = canvas.current;
    if (!section || !sheet) return;
    let gone = false, seen = true, watch: IntersectionObserver | undefined, resize: ResizeObserver | undefined, opening: (() => void) | undefined;
    let last: { x: number; y: number } | null = null;
    const play = (list: Move[]) => { moves.current = list.map((move) => ({ ...move })); wait.current = 0; scene.current?.wake(); };
    const hand = (event: PointerEvent) => {
      const made = scene.current, frame = section.getBoundingClientRect(), wood = box.current?.getBoundingClientRect();
      if (!made || !wood || made.t < 1) return;
      const x = event.clientX, y = event.clientY;
      if (x > wood.left && x < wood.right && y > wood.top && y < wood.bottom && last && (last.x !== x || last.y !== y)) made.brush(x - frame.left, y - frame.top, x - last.x, y - last.y);
      last = { x, y };
    };
    // One page holds several live scenes, and a phone may take the graphics back from one: its photo returns.
    const lost = (event: Event) => { event.preventDefault(); scene.current?.sleep(); scene.current = null; setReady(false); };
    sheet.addEventListener('webglcontextlost', lost);
    const start = async () => {
      const [{ ShellScene, seatsInWord }, data, photo, carved] = await Promise.all([import('./shell/engine'), fetch('/shell-box/pieces.json').then((r) => r.json() as Promise<BoxData>), load('/shell-box/box.webp'), load('/shell-box/box-carved.webp'), document.fonts.load(FACE.font(100), 'صدف Shell')]);
      const made = await oneAtATime(async () => (gone ? null : ShellScene.open(sheet, data, photo, carved)));
      if (!made) return;
      if (gone) { made.destroy(); return; }
      scene.current = made;
      made.setShade(shadeOf(document.documentElement.dataset.theme === 'dark'));
      measure.current = () => {
        const frame = section.getBoundingClientRect(), wood = box.current!.getBoundingClientRect(), text = word.current!;
        const range = document.createRange(); range.selectNodeContents(text);
        const ink = range.getBoundingClientRect(), style = getComputedStyle(text), size = parseFloat(style.fontSize), unit = Math.max(2, size / FACE.grain);
        const mark = text.querySelector('i')!.getBoundingClientRect();
        // the same letters on a small canvas, to know which points of the page are inside them
        const pad = size * FACE.beside, wide = Math.ceil((ink.width + pad * 2) / unit), high = Math.ceil((size * FACE.height) / unit), top = mark.bottom - size * FACE.above;
        const paper = new OffscreenCanvas(wide, high).getContext('2d', { willReadFrequently: true })!;
        paper.scale(1 / unit, 1 / unit);
        paper.font = FACE.font(size); paper.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
        paper.direction = document.documentElement.dir as 'rtl' | 'ltr'; paper.textAlign = 'left'; paper.textBaseline = 'alphabetic';
        paper.fillText(text.dataset.word!, pad, mark.bottom - top);
        const seats = seatsInWord(paper.getImageData(0, 0, wide, high).data, wide, high, unit, ink.left - frame.left - pad, top - frame.top, data.pieces);
        made.layout(frame.width, frame.height, density(), { x: wood.left - frame.left, y: wood.top - frame.top, scale: wood.width / data.width }, seats);
      };
      made.onFrame = (seconds) => {
        const move = moves.current[0];
        if (!move) return false;
        const gap = move.to - made.t, stride = seconds / move.seconds;
        if (Math.abs(gap) > stride) { made.t += Math.sign(gap) * stride; show(made.t); return true; }
        if (made.t !== move.to) { made.t = move.to; show(made.t); }
        wait.current += seconds;
        if (wait.current >= (move.wait ?? 0)) { moves.current.shift(); wait.current = 0; }
        return moves.current.length > 0;
      };
      const frame = section.getBoundingClientRect();
      made.size(frame.width, frame.height, density());
      await nextFrame();
      if (gone || !scene.current) return;
      measure.current();
      setReady(true);
      let settle = 0, first = true;
      resize = new ResizeObserver(() => { if (first) { first = false; return; } clearTimeout(settle); settle = window.setTimeout(() => { if (!gone && scene.current) measure.current(); }, 120); });
      resize.observe(section);
      watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) scene.current?.wake(); else scene.current?.sleep(); });
      watch.observe(section);
      section.addEventListener('pointermove', hand, { passive: true });
      if (!calm()) opening = whenSeen(box.current!, () => play(OPENING), { share: 0.6 });
    };
    // It is not the first section here, so it loads when the page comes near it and opens when it is seen.
    const near = whenNear(section, () => { start().catch((error: unknown) => console.error('ShellStage: the live box did not start, its photo stays', error)); });
    return () => { gone = true; near(); opening?.(); sheet.removeEventListener('webglcontextlost', lost); watch?.disconnect(); resize?.disconnect(); section.removeEventListener('pointermove', hand); scene.current?.destroy(); scene.current = null; };
  }, [hero, word, box]);

  useEffect(() => { void document.fonts.ready.then(() => { if (scene.current) measure.current(); }); }, [lang]);
  useEffect(() => { scene.current?.setShade(shadeOf(dark)); }, [dark]);

  const steps = [
    t('يُقصّ الصدف باليد، صدفة بعد صدفة.', 'The shell is cut by hand, piece by piece.'),
    t('تُثبَّت كل صدفة في الحفر الذي يطابقها.', 'Each piece is set into the carving that fits it.'),
    t('ثم يُصقل السطح حتى يصير بمستوى واحد.', 'Then the surface is polished until it is level.'),
  ];
  return (
    <>
      <canvas ref={canvas} className="shell-canvas" data-ready={ready} aria-hidden="true" />
      <div className="shell-control" data-ready={ready} inert={!ready}>
        <label htmlFor="shell">{t('حرّك الصدف', 'Move the shell')}</label>
        <input
          id="shell" ref={slider} type="range" min="0" max="1000" defaultValue="1000" aria-valuetext={steps[step]}
          onPointerDown={() => { moves.current = []; }}
          onInput={(event) => { const made = scene.current; if (!made) return; moves.current = []; made.t = event.currentTarget.valueAsNumber / 1000; show(made.t); made.wake(); }}
        />
        <p>{steps[step]}</p>
      </div>
    </>
  );
}

/** The shadows the pieces throw on the wall. On the light stone they are deeper, because white shell is pale there. */
const shadeOf = (dark: boolean): Shade => (dark ? [0.02, 0.02, 0, 0.26] : [0.13, 0.07, 0.04, 0.46]);

/** The shell pieces of the real box leave the wood, write their own name on the wall, and go back, each to its place. */
export function ShellBox({ piece }: { piece: Piece }) {
  const { t } = useLang();
  const hero = useRef<HTMLElement>(null), word = useRef<HTMLDivElement>(null), box = useRef<HTMLImageElement>(null);
  const letters = t('صدف', 'Shell');
  return (
    <section className="shell-scene ground" ref={hero} aria-labelledby="shell-title">
      <div className="shell-room"><div className="shell-word" ref={word} data-word={letters} aria-hidden="true">{letters}<i /></div></div>
      <div className="shell-box">
        <img className="cast" src="/shell-box/shadow.webp" alt="" loading="lazy" />
        <img className="box" ref={box} src="/shell-box/box.webp" width="900" height="740" loading="lazy" alt={t('صندوق من خشب داكن، على غطائه وردة وأغصان من الصدف الأبيض', 'A dark wooden box with a flower and branches of white shell on its lid')} />
      </div>
      <ShellStage hero={hero} word={word} box={box} />
      <div className="shell-copy">
        <h2 id="shell-title">{t('كل صدفة قُصّت لمكانها', 'Every shell is cut for its place')}</h2>
        <p>{t('صناديق وصوانٍ وشناتي مطعّمة بالصدف، يصنعها حرفيون سوريون باليد.', 'Boxes, trays and bags inlaid with shell, made by hand by Syrian craftspeople.')}</p>
        <Link className="solid" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link>
        <PieceLine piece={piece} />
      </div>
    </section>
  );
}
