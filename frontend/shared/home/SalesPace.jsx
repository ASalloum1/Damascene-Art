import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { isolateMoney } from '../inlineValue.jsx';
import { timeText } from '../staffDateTime.mjs';
import { centsText, changeWords, hourText, paceLine, paceOf } from './homeModel.mjs';
import { useHome } from './homeContext.js';
import { FigureLink } from './Money.jsx';
import s from './Home.module.css';

const WIDE = 100;
const HIGH = 100;

/**
 * Today's sales: the figure, how it stands against the same day last week at the same hour, and both days as they
 * grew. The line reads from the right in Arabic, like the rest of the page.
 */
export default function SalesPace({ label, pace, asOf, timeZone, onOpen, testId, children }) {
  const { lang, t } = useHome();
  const text = paceOf(pace, lang);
  const line = paceLine(pace, asOf, timeZone);
  if (!text) return null;
  const words = changeWords(text.percent, lang);
  const Arrow = text.percent < 0 ? ArrowDown : ArrowUp;
  return (
    <div className={s.pace}>
      <div className={s.paceHead}>
        <h2 className={s.figureName}><FigureLink data-testid={testId} onClick={onOpen}>{label}</FigureLink></h2>
        <p className={s.key}>
          <bdi dir="ltr">{centsText(text.today)}</bdi>
          {text.percent !== null ? (
            <span className={s.change} data-up={text.percent > 0 || undefined}>
              {text.percent !== 0 ? <Arrow size={14} strokeWidth={2.25} aria-hidden="true" /> : null}
              <span>{words}</span>
            </span>
          ) : null}
        </p>
        <p className={s.note}>{isolateMoney(text.text)}</p>
        {children}
      </div>
      {line ? <PaceChart line={line} text={text} label={`${label} ${centsText(text.today)}. ${words} ${text.text}`} asOf={asOf} timeZone={timeZone} t={t} /> : null}
    </div>
  );
}

function PaceChart({ line, text, label, asOf, timeZone, t }) {
  const { lang } = useHome();
  const english = lang === 'en';
  const [hour, setHour] = useState(null);
  const place = (x) => (english ? x : 1 - x);
  const path = (points) => points.map((p, i) => `${i ? 'L' : 'M'}${(place(p.x) * WIDE).toFixed(2)} ${((1 - p.y) * HIGH).toFixed(2)}`).join('');
  const last = line.today.at(-1);
  const read = hour === null ? null : { then: line.then.find((p) => p.hour === hour), today: line.today.find((p) => p.hour === hour || (p === last && Math.ceil(p.hour) === hour)) };

  function follow(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = place(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
    setHour(Math.min(line.to, Math.max(line.from, Math.round(line.from + x * (line.to - line.from)))));
  }

  return (
    <figure className={s.chart} role="img" aria-label={label}>
      <figcaption className={s.chartKeys} aria-hidden="true">
        <span data-line="today">
          {t('اليوم', 'Today')}
          {read ? <b><bdi dir="ltr">{read.today ? centsText(read.today.cents) : '—'}</bdi></b> : null}
        </span>
        {text.comparable ? (
          <span data-line="then">
            {text.lastDay}
            {read ? <b><bdi dir="ltr">{centsText(read.then.cents)}</bdi></b> : null}
          </span>
        ) : null}
        {read ? <span className={s.chartHour}>{read.today === last ? timeText(asOf, english, timeZone) : hourText(hour, english)}</span> : null}
      </figcaption>
      <div className={s.plot} onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setHour(null)} aria-hidden="true">
        <svg viewBox={`0 0 ${WIDE} ${HIGH}`} preserveAspectRatio="none">
          {text.comparable ? <path d={path(line.then)} className={s.lineThen} /> : null}
          <path d={path(line.today)} className={s.lineToday} />
        </svg>
        {read ? <i className={s.cursor} style={{ left: `${place((hour - line.from) / (line.to - line.from)) * 100}%` }} /> : null}
        <i className={s.dot} style={{ left: `${place(last.x) * 100}%`, top: `${(1 - last.y) * 100}%` }} />
      </div>
      <div className={s.ticks} aria-hidden="true">
        {line.ticks.map(({ hour: at, x }) => <span key={at} style={{ left: `${place(x) * 100}%` }} data-edge={place(x) < 0.04 ? 'left' : place(x) > 0.96 ? 'right' : undefined}>{hourText(at, english)}</span>)}
      </div>
    </figure>
  );
}
