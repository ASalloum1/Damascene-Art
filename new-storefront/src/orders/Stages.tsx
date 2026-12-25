import { Check, Package, Truck } from 'lucide-react';
import { dayOf, shortDay } from '../lib/date';
import { useLang } from '../lib/lang';
import { ORDER_STATUS } from './words';

const STAGES = ['new', 'processing', 'shipped', 'completed'] as const;
type Props = {
  /** Where it stands now: 0 to 3. The last one is not on the way to anything, so it is done as soon as it is reached. */
  step: number;
  label: string; days: Partial<Record<string, string | null>>;
  /** Another name for the first stage. */
  first?: string; wide?: boolean;
};

/** The four stages of an order, with the day each one was reached. A custom order goes through the same ones. */
export function Stages({ step, label, days, first, wide }: Props) {
  const { t, lang } = useLang();
  return (
    <ol className="stages" aria-label={label} data-wide={wide || undefined}>
      {STAGES.map((key, at) => {
        const here = at === step && key !== 'completed', done = at < step || (at === step && !here), day = at <= step ? days[key] : null;
        return (
          <li key={key} aria-current={here ? 'step' : undefined} data-done={done || undefined}>
            <span className="stage-mark" aria-hidden="true">{done ? <Check /> : key === 'shipped' ? <Truck /> : <Package />}</span>
            <p><strong>{at === 0 && first ? first : ORDER_STATUS[key][lang]}</strong>{day && <time dateTime={day}>{wide ? dayOf(day, lang) : shortDay(day, lang)}</time>}{here && <span className="stage-here">{t('هنا الآن', 'Here now')}</span>}</p>
          </li>
        );
      })}
    </ol>
  );
}
