import { useState, type ReactNode } from 'react';
import { dayOf, shortDay } from '../lib/date';
import { useLang } from '../lib/lang';
import type { Stage } from '../orders/orderFacts';
import { nextOf, shareOf, WORDS } from './words';

/** Which stage the visitor looks at. The order itself stays where it is. */
export function useRoad(stages: Stage[]) {
  const here = stages.findIndex((one) => one.here), real = here < 0 ? stages.length - 1 : here;
  const [seen, look] = useState<number | null>(null);
  const at = seen ?? real;
  return { at, real, away: at !== real, look: (to: number) => look(to === real ? null : to), back: () => look(null), share: seen === null ? shareOf(stages) : (at + 1) / stages.length };
}
export type Road = ReturnType<typeof useRoad>;

/**
 * Where the order is, said by its stages: behind it in small ink, the present one as large as the page allows, and what is still
 * to come carved in the wall. Each one can be pressed: the picture shows how far the order is then. The next one also stands in plain words.
 */
export function RoadWords({ stages, road, custom = false, children }: { stages: Stage[]; road: Road; custom?: boolean; children?: ReactNode }) {
  const { t, lang } = useLang();
  const words = WORDS[lang][custom ? 'request' : 'stage'], { at, real } = road, shown = stages[at], next = nextOf(stages, words);
  return (
    <div className="mo-road">
      <ol aria-label={t('مراحل الطلب', 'The stages of the order')}>{stages.map((stage, i) => {
        const name = <button className={i === real ? undefined : i > real ? 'spot carved' : 'spot'} aria-pressed={at === i} aria-current={i === real ? 'step' : undefined} onClick={() => road.look(i)}>{i < real ? words[stage.key].done : i > real ? words[stage.key].ahead ?? words[stage.key].name : words[stage.key].name}</button>;
        return (
          <li key={stage.key} data-when={i < real ? 'done' : i === real ? 'now' : 'later'}>
            {i === real ? <h1>{name}</h1> : name}
            {i < real && stage.day && <time dateTime={stage.day}>{shortDay(stage.day, lang)}</time>}
          </li>
        );
      })}</ol>
      <p className="mo-say" aria-live="polite">
        {at < real ? <>{words[shown.key].done}{shown.day && <>{t('، ', ', ')}<time dateTime={shown.day}>{dayOf(shown.day, lang)}</time></>}.</>
          : at > real ? words[shown.key].later
            : <>{words[shown.key].now}{shown.day && <> <time dateTime={shown.day}>{dayOf(shown.day, lang)}</time></>}</>}
        {road.away && <> <button className="link" onClick={road.back}>{t('أين هو الآن؟', 'Where is it now?')}</button></>}
      </p>
      {next && <p className="mo-next" data-away={road.away || undefined}>{t('الخطوة التالية: ', 'Next step: ')}<strong>{next}</strong></p>}
      {children}
    </div>
  );
}
