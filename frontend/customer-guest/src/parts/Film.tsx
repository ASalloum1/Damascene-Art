import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../lib/lang';

/** A short silent loop: its source loads near the screen, it stops off the screen, and a pause by hand is kept. */
export function Film({ label }: { label: string }) {
  const { t } = useLang();
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const byHand = useRef<'play' | 'pause' | null>(null);

  useEffect(() => {
    const node = video.current;
    if (!node) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = () => { if (byHand.current === 'pause' || (calm && byHand.current !== 'play')) return; node.play().catch(() => { /* the poster and the button stay */ }); };
    let near = false;
    const watch = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !near) { near = true; node.preload = 'auto'; }
      if (entry.intersectionRatio > 0.25) start(); else node.pause();
    }, { rootMargin: '200px 0px', threshold: [0, 0.25, 0.3] });
    const hidden = () => { if (document.hidden) node.pause(); else if (node.getBoundingClientRect().top < innerHeight && node.getBoundingClientRect().bottom > 0) start(); };
    watch.observe(node);
    document.addEventListener('visibilitychange', hidden);
    return () => { watch.disconnect(); document.removeEventListener('visibilitychange', hidden); };
  }, []);

  const press = () => {
    const node = video.current!;
    if (node.paused) { byHand.current = 'play'; void node.play(); } else { byHand.current = 'pause'; node.pause(); }
  };
  return (
    <div className="film">
      <video ref={video} muted loop playsInline preload="none" poster="/film/board.webp" width={1600} height={900} aria-label={label} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}>
        <source src="/film/board-small.mp4" type="video/mp4" media="(max-width: 900px)" />
        <source src="/film/board.mp4" type="video/mp4" />
      </video>
      <button className="film-button" onClick={press} aria-label={playing ? t('أوقف الفيلم', 'Pause the film') : t('شغّل الفيلم', 'Play the film')}>{playing ? <Pause aria-hidden /> : <Play aria-hidden />}</button>
    </div>
  );
}
