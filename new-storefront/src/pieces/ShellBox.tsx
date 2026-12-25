import { useEffect, useRef, useState, type RefObject } from 'react';
import { usePrefs } from '../lib/prefs';
import { ShellScene, seatsInWord, type BoxData } from './shell/engine';

const load = (src: string) => new Promise<HTMLImageElement>((done, fail) => { const image = new Image(); image.onload = () => done(image); image.onerror = fail; image.src = src; });
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where the shell is: 0 = all of it in the word, 1 = all of it back in the wood. */
type Move = { to: number; seconds: number; wait?: number };
const OPENING: Move[] = [{ to: 1, seconds: 0.01, wait: 0.7 }, { to: 0, seconds: 2.1, wait: 1.3 }, { to: 1, seconds: 3.4 }];

export function HeroStage({ hero, word, box }: { hero: RefObject<HTMLElement | null>; word: RefObject<HTMLElement | null>; box: RefObject<HTMLImageElement | null> }) {
  const { t, lang, theme } = usePrefs();
  const canvas = useRef<HTMLCanvasElement>(null), scene = useRef<ShellScene>(null), slider = useRef<HTMLInputElement>(null);
  const moves = useRef<Move[]>([]), wait = useRef(0), measure = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false), [step, setStep] = useState(2);

  const show = (value: number) => {
    if (slider.current) { slider.current.value = String(Math.round(value * 1000)); slider.current.style.setProperty('--at', `${value * 100}%`); }
    setStep(value < 0.12 ? 0 : value < 0.97 ? 1 : 2);
  };
  const play = (list: Move[]) => { moves.current = list.map((move) => ({ ...move })); wait.current = 0; scene.current?.wake(); };

  useEffect(() => {
    const section = hero.current, sheet = canvas.current;
    if (!section || !sheet) return;
    let gone = false, seen = true, watch: IntersectionObserver | undefined, resize: ResizeObserver | undefined;
    let last: { x: number; y: number } | null = null;
    const hand = (event: PointerEvent) => {
      const made = scene.current, frame = section.getBoundingClientRect(), wood = box.current?.getBoundingClientRect();
      if (!made || !wood || made.t < 1) return;
      const x = event.clientX, y = event.clientY;
      if (x > wood.left && x < wood.right && y > wood.top && y < wood.bottom && last && (last.x !== x || last.y !== y)) made.brush(x - frame.left, y - frame.top, x - last.x, y - last.y);
      last = { x, y };
    };
    (async () => {
      const [data, photo, carved] = await Promise.all([fetch('/shell-box/pieces.json').then((r) => r.json() as Promise<BoxData>), load('/shell-box/box.webp'), load('/shell-box/box-carved.webp'), document.fonts.load('900 100px "Kufam Variable"', 'صدف Shell')]);
      if (gone) return;
      const made = new ShellScene(sheet, data, photo, carved);
      scene.current = made;
      measure.current = () => {
        const frame = section.getBoundingClientRect(), wood = box.current!.getBoundingClientRect(), text = word.current!;
        const range = document.createRange(); range.selectNodeContents(text);
        const ink = range.getBoundingClientRect(), style = getComputedStyle(text), size = parseFloat(style.fontSize), unit = Math.max(2, size / 72);
        const mark = text.querySelector('i')!.getBoundingClientRect();
        // the same letters on a small canvas, to know which points of the page are inside them
        const pad = size * 0.3, wide = Math.ceil((ink.width + pad * 2) / unit), high = Math.ceil((size * 1.5) / unit), top = mark.bottom - size * 1.15;
        const paper = new OffscreenCanvas(wide, high).getContext('2d', { willReadFrequently: true })!;
        paper.scale(1 / unit, 1 / unit);
        paper.font = `900 ${size}px "Kufam Variable"`; paper.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
        paper.direction = document.documentElement.dir as 'rtl' | 'ltr'; paper.textAlign = 'left'; paper.textBaseline = 'alphabetic';
        paper.fillText(text.dataset.word!, pad, mark.bottom - top);
        const seats = seatsInWord(paper.getImageData(0, 0, wide, high).data, wide, high, unit, ink.left - frame.left - pad, top - frame.top, data.pieces);
        made.layout(frame.width, frame.height, Math.min(devicePixelRatio || 1, 2), { x: wood.left - frame.left, y: wood.top - frame.top, scale: wood.width / data.width }, seats);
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
      measure.current();
      setReady(true);
      let settle = 0, first = true;
      resize = new ResizeObserver(() => { if (first) { first = false; return; } clearTimeout(settle); settle = window.setTimeout(() => { if (!gone) measure.current(); }, 120); });
      resize.observe(section);
      watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) made.wake(); else made.sleep(); });
      watch.observe(section);
      section.addEventListener('pointermove', hand, { passive: true });
      if (!still()) play(OPENING);
    })().catch(() => { /* without WebGL2 the photo of the finished box stays, and the control is not shown */ });
    return () => { gone = true; watch?.disconnect(); resize?.disconnect(); section.removeEventListener('pointermove', hand); scene.current?.destroy(); scene.current = null; };
  }, [hero, word, box]);

  useEffect(() => { document.fonts.ready.then(() => measure.current()); }, [lang]);
  useEffect(() => { scene.current?.setShade(theme === 'dark' ? [0.02, 0.02, 0] : [0.16, 0.08, 0.02]); }, [theme]);

  const steps = [
    t('يُقصّ الصدف باليد، قطعةً قطعة.', 'The shell is cut by hand, piece by piece.'),
    t('تُثبَّت كل قطعة في الحفر الذي يطابقها.', 'Each piece is set into the carving that fits it.'),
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

/* The section that holds it, from pages/Home.tsx of the same site. */
export function ShellBox() {
  const { t, name } = usePrefs(), { products } = useCatalogue();
  const hero = useRef<HTMLElement>(null), word = useRef<HTMLDivElement>(null), box = useRef<HTMLImageElement>(null);
  const find = (id: number) => products?.find((product) => product.id === id);
  const shown = find(29), letters = t('صدف', 'Shell');
  return (
    <section className="shell-scene" ref={hero}>
      <div className="shell-word" ref={word} data-word={letters} aria-hidden="true">{letters}<i /></div>
      <div className="shell-box">
        <img className="cast" src="/shell-box/shadow.webp" alt="" />
        <img className="box" ref={box} src="/shell-box/box.webp" width="900" height="740" fetchPriority="high" alt={t('صندوق من خشب داكن، على غطائه وردة وأغصان من الصدف الأبيض', 'A dark wooden box with a flower and branches of white shell on its lid')} />
      </div>
      <HeroStage hero={hero} word={word} box={box} />
      <div className="shell-copy">
        <h1>{t('كل صدفة قُصّت لمكانها', 'Every shell is cut for its place')}</h1>
        <p>{t('صناديق وصوانٍ وشناتي مطعّمة بالصدف، يصنعها حرفيون سوريون باليد.', 'Boxes, trays and bags inlaid with shell, made by hand by Syrian craftspeople.')}</p>
        <div className="shell-links">
          <Link className="act" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link>
          {shown && <Link className="link" to={`/product/${shown.id}`}><span>{name(shown)}&nbsp;<Money value={priceOf(shown)} /></span></Link>}
        </div>
      </div>
    </section>
  );
}
