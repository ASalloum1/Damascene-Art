import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent, type Ref } from 'react';
import { useLang } from '../lib/lang';
import { useDark } from '../lib/theme';
import { MirrorScene } from './scene';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const canDraw = () => {
  try { return Boolean(document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })); } catch { return false; }
};
const GLASS = 400 / 1300; // where the middle of the glass sits in the picture of the mirror

export type StageHandle = { scene: MirrorScene | null };
type Props = {
  at: number;
  pictureAt: (index: number) => string | undefined;
  camera: MediaStream | null;
  label: string;
  onTurn: (by: 1 | -1) => void;
  onEnter: () => void;
  ref?: Ref<StageHandle>;
};

/** The hand mirror. WebGL when the browser can, otherwise the same photo with the picture in its glass. */
export function MirrorStage({ at, pictureAt, camera, label, onTurn, onEnter, ref }: Props) {
  const { dir } = useLang();
  const dark = useDark();
  const [rich, setRich] = useState(() => !reduced() && canDraw());
  const canvas = useRef<HTMLCanvasElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const scene = useRef<MirrorScene | null>(null);
  const order = dir === 'rtl' ? -1 : 1; // the next piece stands where the eye reads next
  useImperativeHandle(ref, () => ({ get scene() { return scene.current; } }), []);

  useLayoutEffect(() => {
    if (!rich || !canvas.current) return;
    const node = canvas.current;
    let made: MirrorScene;
    try {
      made = new MirrorScene(node, { night: document.documentElement.dataset.theme === 'dark', lift: true, onDrawn: () => node.toggleAttribute('data-drawn', true), onFail: () => setRich(false) });
    } catch (error) {
      console.error('MirrorStage', error);
      queueMicrotask(() => setRich(false));
      return;
    }
    scene.current = made;
    const hero = node.parentElement!;
    const coarse = matchMedia('(pointer: coarse)').matches;
    const follow = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== 'mouse' || !slot.current) return;
      const box = slot.current.getBoundingClientRect();
      made.leanTo((event.clientX - box.left - box.width / 2) / (innerWidth * 0.5), (event.clientY - box.top - box.height * GLASS) / (innerHeight * 0.55));
    };
    const rest = () => made.leanTo(0, 0);
    // A phone has no pointer to follow, so scrolling tips the mirror.
    const scrolled = () => { if (coarse) made.leanTo(Math.min(1, scrollY / innerHeight) * 0.6, -Math.min(1, scrollY / innerHeight) * 1.6); };
    hero.addEventListener('pointermove', follow);
    hero.addEventListener('pointerleave', rest);
    addEventListener('scroll', scrolled, { passive: true });
    return () => {
      hero.removeEventListener('pointermove', follow);
      hero.removeEventListener('pointerleave', rest);
      removeEventListener('scroll', scrolled);
      made.destroy();
      scene.current = null;
    };
  }, [rich]);

  useLayoutEffect(() => {
    if (!rich || !canvas.current || !slot.current) return;
    const measure = () => {
      if (!canvas.current || !slot.current) return;
      const field = canvas.current.getBoundingClientRect();
      const box = slot.current.getBoundingClientRect();
      const roll = Number(getComputedStyle(slot.current).getPropertyValue('--roll')) || 0;
      scene.current?.setPlace({ x: box.left - field.left + box.width / 2, y: box.top - field.top + box.height * GLASS, height: box.height, roll });
    };
    const watch = new ResizeObserver(measure);
    watch.observe(slot.current);
    watch.observe(canvas.current);
    measure();
    return () => watch.disconnect();
  }, [rich, dir]);

  useEffect(() => { scene.current?.setNight(dark); }, [dark, rich]);

  useEffect(() => {
    const made = scene.current;
    if (!made) return;
    for (const step of [0, 1, -1]) {
      const url = pictureAt(at + step);
      if (url) made.put((at + step) * order, url);
    }
    made.goTo(at * order);
  }, [at, order, pictureAt, rich]);

  useEffect(() => {
    const node = video.current;
    if (!node) return;
    node.srcObject = camera;
    if (!camera) { scene.current?.setLive(null); return; }
    let live = true;
    node.play().then(() => { if (live) scene.current?.setLive(node); }, () => { /* the still glass stays */ });
    return () => { live = false; };
  }, [camera, rich]);

  const hand = useRef<{ x: number; when: number } | null>(null);
  const pulled = (event: PointerEvent, from: number) => -(event.clientX - from) / ((slot.current!.offsetHeight * (490 / 1300)) / 0.82);
  const grab = (event: PointerEvent) => {
    if (camera || event.button !== 0) return;
    hand.current = { x: event.clientX, when: event.timeStamp };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pull = (event: PointerEvent) => { if (hand.current) scene.current?.drag(pulled(event, hand.current.x)); };
  const drop = (event: PointerEvent) => {
    if (!hand.current) return;
    const moved = pulled(event, hand.current.x);
    const speed = moved / Math.max(1, event.timeStamp - hand.current.when);
    const quick = event.timeStamp - hand.current.when < 400;
    hand.current = null;
    scene.current?.drag(null);
    if (event.type === 'pointerup' && quick && Math.abs(moved) < 0.02) onEnter();
    else if (event.type === 'pointerup' && (Math.abs(moved) > 0.28 || Math.abs(speed) > 0.0011)) onTurn((Math.sign(moved) * order) as 1 | -1);
  };

  const picture = pictureAt(at);
  return (
    <>
      {rich && <canvas ref={canvas} className="mirror-canvas" aria-hidden="true" />}
      <div ref={slot} className="mirror-slot" role="img" aria-label={label} onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}>
        {rich ? <video ref={video} muted playsInline hidden /> : (
          <div className="mirror-still">
            <span className="mirror-still-glass">
              {picture && !camera && <img key={picture} src={picture} alt="" />}
              <video ref={video} muted playsInline hidden={!camera} />
            </span>
            <img className="mirror-still-frame" src="/mirror/mirror.webp" alt="" width={940} height={1300} />
          </div>
        )}
      </div>
    </>
  );
}
