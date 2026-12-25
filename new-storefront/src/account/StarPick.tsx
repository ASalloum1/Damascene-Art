import { Star } from 'lucide-react';
import type { useStarChoice } from './useStarChoice';

/** One to five stars, as in the review of a product (parts/OwnReview.tsx). */
export function StarPick({ choice: { group, onKeyDown, label, stars, word }, disabled }: { choice: ReturnType<typeof useStarChoice>; disabled?: boolean }) {
  return (
    <fieldset ref={group} className="pick" onKeyDown={onKeyDown} disabled={disabled}>
      <legend className="sr">{label}</legend>
      {stars.map(({ stars: one, lit, text, input }) => <label key={one} data-on={lit || undefined}><input className="sr" {...input} /><Star aria-hidden /><span className="sr">{text}</span></label>)}
      <span aria-hidden="true">{word}</span>
    </fieldset>
  );
}
