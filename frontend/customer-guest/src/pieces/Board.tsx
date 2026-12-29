import { RotateCcw, Undo2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import type { Piece } from '../lib/api';
import { counted, STONES } from '../lib/count';
import { passFocus } from '../lib/focus';
import { useLang } from '../lib/lang';
import { PieceLine } from '../parts/PieceLine';
import { corners, jumps, place, same, SIZE, START, type Game, type Square } from './board';

// The question: can I really play on it? A short game on the board of the photo, with the stones of the photo.
const pin = (square: Square) => {
  const { x, y, width } = place(square);
  return { '--x': (x / SIZE.w) * 100, '--y': (y / SIZE.h) * 100, '--w': (width / SIZE.w) * 100, zIndex: Math.round(y) } as CSSProperties;
};
const outline = (square: Square) => corners(square).map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
const clip = (square: Square) => `polygon(${corners(square, 0).map(({ x, y }) => `${((x / SIZE.w) * 100).toFixed(2)}% ${((y / SIZE.h) * 100).toFixed(2)}%`).join(',')})`;

export function Board({ piece }: { piece: Piece }) {
  const { t, lang } = useLang();
  const [past, setPast] = useState<Game[]>([START]);
  const [wrong, setWrong] = useState(false);
  const game = past[past.length - 1], open = jumps(game), left = game.others.length, won = left === 0, stuck = !won && !open.length;
  const stone = useRef<HTMLImageElement>(null), before = useRef<DOMRect | null>(null), table = useRef<HTMLDivElement>(null);

  const hold = () => { before.current = stone.current?.getBoundingClientRect() ?? null; setWrong(false); };
  const jump = (to: Square, over: Square) => { hold(); setPast((all) => [...all, { mine: to, others: game.others.filter((one) => !same(one, over)) }]); };
  const back = () => { hold(); setPast((all) => (all.length > 1 ? all.slice(0, -1) : all)); };
  const again = () => { hold(); setPast([START]); };
  const miss = (event: MouseEvent) => { if (!(event.target as Element).closest('button') && !won) setWrong(true); };

  // The stone is lifted, carried over and put down: a short arc between the two squares, never a slide.
  useLayoutEffect(() => {
    const node = stone.current, from = before.current;
    before.current = null;
    if (!node || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const now = node.getBoundingClientRect(), dx = from.left - now.left + (from.width - now.width) / 2, dy = from.top - now.top + (from.height - now.height) / 2;
    if (Math.abs(dx) + Math.abs(dy) < 2) return;
    node.animate([{ translate: `${dx}px ${dy}px`, scale: 1 }, { translate: `${dx / 2}px ${dy / 2 - now.height * 0.75}px`, scale: 1.12, offset: 0.5 }, { translate: '0 0', scale: 1 }], { duration: 420, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' });
  }, [past]);

  return (
    <section className="board" aria-labelledby="board-title">
      <div className="board-table" ref={table} onClick={miss}>
        <img src="/board/board.webp" width={SIZE.w} height={SIZE.h} loading="lazy" alt={t('صندوق طاولة زهر مغلق، على وجهه رقعة مربعات من الصدف، وعليها أحجار لعب', 'A closed backgammon box with a board of shell squares on its face, and stones on it')} />
        <svg viewBox={`0 0 ${SIZE.w} ${SIZE.h}`} aria-hidden="true">{open.map(({ to }) => <polygon key={`${to.x}-${to.y}`} points={outline(to)} />)}</svg>
        {game.others.map((one) => <img key={`${one.x}-${one.y}`} className="stone" style={pin(one)} src="/board/dark.webp" alt="" />)}
        <img ref={stone} className="stone mine" style={pin(game.mine)} src="/board/light.webp" alt="" />
        {open.map(({ to, over }) => (
          <button key={`${to.x}-${to.y}`} className="square" style={{ clipPath: clip(to) }} onClick={(event) => { passFocus(event, '.square, .board-verbs button'); jump(to, over); }}
            aria-label={t(`اقفز إلى الصف ${to.y + 1}، المربع ${to.x + 1}`, `Jump to row ${to.y + 1}, square ${to.x + 1}`)} />
        ))}
      </div>
      <div className="board-words">
        <h2 id="board-title">{t('هل ألعب عليها فعلاً؟', 'Can I really play on it?')}</h2>
        <p>{t('جرّب. حجرك الفاتح يقفز فوق حجر ملاصق إلى المربع الفارغ خلفه، ويأخذه. خذها كلها.', 'Try it. Your light stone jumps over a neighbour into the empty square behind it, and takes it. Take them all.')}</p>
        <p className="board-said" aria-live="polite">
          {won ? t('أخذتها كلها. اللعبة لك.', 'You took them all. The game is yours.')
            : stuck ? t(`لا قفزة من هنا، وبقي ${counted(left, lang, STONES, ['stone', 'stones'])}. ارجع خطوة.`, `No jump from here, and ${counted(left, lang, STONES, ['stone', 'stones'])} left. Go one step back.`)
              : wrong ? t('هذا المربع لا يصل إليه حجرك. المربعات المضاءة هي المفتوحة أمامك.', 'Your stone cannot reach that square. The lit squares are open to you.')
                : t(`بقي ${counted(left, lang, STONES, ['stone', 'stones'])}.`, `${counted(left, lang, STONES, ['stone', 'stones'])} left.`)}
        </p>
        <div className="board-verbs">
          <button className="quiet" onClick={(event) => { if (past.length === 2) passFocus(event, '.square'); back(); }} disabled={past.length < 2}><Undo2 aria-hidden /> {t('ارجع خطوة', 'One step back')}</button>
          <button className="quiet" onClick={(event) => { passFocus(event, '.square'); again(); }} disabled={past.length < 2}><RotateCcw aria-hidden /> {t('من البداية', 'Start again')}</button>
        </div>
        <PieceLine piece={piece} />
      </div>
    </section>
  );
}
