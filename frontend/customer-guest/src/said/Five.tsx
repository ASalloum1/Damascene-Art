import { CircleAlert, Star } from 'lucide-react';
import { useId, type RefCallback } from 'react';
import type { useStarChoice } from '../account/useStarChoice';
import { STAR_WORDS } from '../account/words/rate';
import { useLang } from '../lib/lang';

const ALL = [1, 2, 3, 4, 5];
/** Stars that were given. They always stand beside the words that say the same. */
export const Five = ({ stars, large }: { stars: number; large?: boolean }) => <span className="sd-five" data-large={large || undefined} aria-hidden="true">{ALL.map((n) => <Star key={n} data-on={n <= stars || undefined} />)}</span>;

/** Giving them: five controls as wide as a finger. Before a choice the two ends say which is which. */
export function StarChoice({ choice, first, wrong }: { choice: ReturnType<typeof useStarChoice>; first?: (stars: number) => RefCallback<HTMLElement> | undefined; wrong?: string | null }) {
  const { t } = useLang();
  const { group, onKeyDown, label, row, stars, word } = choice, error = useId();
  return (
    <fieldset ref={group} className="sd-pick" onKeyDown={onKeyDown} aria-describedby={wrong ? error : undefined}>
      <legend>{label}</legend>
      <div {...row}>{stars.map(({ stars: n, lit, text, label: under, input }) => <label key={n} data-lit={lit || undefined} {...under}><input className="sr" {...input} ref={first?.(n)} /><Star aria-hidden /><span className="sr">{text}</span></label>)}</div>
      <p aria-hidden="true">{word ? <strong>{word}</strong> : <><span>{t(...STAR_WORDS[1])}</span><span>{t(...STAR_WORDS[5])}</span></>}</p>
      {wrong && <p className="field-error" id={error} role="alert"><CircleAlert aria-hidden /> {wrong}</p>}
    </fieldset>
  );
}
