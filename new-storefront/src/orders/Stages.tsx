import { Check, Package, Truck } from 'lucide-react';
import { dayOf, shortDay } from '../lib/date';
import { useLang } from '../lib/lang';
import type { Stage } from './orderFacts';
import { ORDER_WORDS } from './words';

/** The four stages of an order, with the day each one was reached. A custom order goes through the same ones. */
export function Stages({ stages, label, wide }: { stages: Stage[]; label: string; wide?: boolean }) {
  const { lang } = useLang();
  return (
    <ol className="stages" aria-label={label} data-wide={wide || undefined}>
      {stages.map(({ key, text, reached, here, day }) => (
        <li key={key} aria-current={here ? 'step' : undefined} data-done={reached || undefined}>
          <span className="stage-mark" aria-hidden="true">{reached ? <Check /> : key === 'shipped' ? <Truck /> : <Package />}</span>
          <p><strong>{text}</strong>{day && <time dateTime={day}>{wide ? dayOf(day, lang) : shortDay(day, lang)}</time>}{here && <span className="stage-here">{ORDER_WORDS[lang].hereNow}</span>}</p>
        </li>
      ))}
    </ol>
  );
}
