import { Star } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { counted, STARS } from '../lib/count';
import { useLang } from '../lib/lang';

const WORDS: Record<number, [ar: string, en: string]> = { 1: ['ضعيف', 'Poor'], 2: ['مقبول', 'Fair'], 3: ['جيد', 'Good'], 4: ['جيد جداً', 'Very good'], 5: ['ممتاز', 'Excellent'] };

/** One to five stars, as in the review of a product (parts/OwnReview.tsx). */
export function StarPick({ value, onChange, disabled }: { value: number; onChange: (stars: number) => void; disabled?: boolean }) {
  const { t, lang, dir } = useLang();
  const box = useRef<HTMLFieldSetElement>(null);
  // In Arabic the stars run from the right, so the left arrow gives one more.
  const arrows = (event: KeyboardEvent) => {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight', back = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const by = event.key === 'ArrowUp' || event.key === forward ? 1 : event.key === 'ArrowDown' || event.key === back ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    const stars = Math.min(5, Math.max(1, value + by));
    onChange(stars);
    box.current?.querySelector<HTMLInputElement>(`input[value='${stars}']`)?.focus();
  };
  return (
    <fieldset ref={box} className="pick" onKeyDown={arrows} disabled={disabled}>
      <legend className="sr">{t('تقييمك بالنجوم', 'Your rating')}</legend>
      {[1, 2, 3, 4, 5].map((stars) => (
        <label key={stars} data-on={stars <= value || undefined}>
          <input className="sr" type="radio" name="store-rating" value={stars} checked={value === stars} onChange={() => onChange(stars)} />
          <Star aria-hidden /><span className="sr">{counted(stars, lang, STARS, ['star', 'stars'])}، {t(...WORDS[stars])}</span>
        </label>
      ))}
      <span aria-hidden="true">{value ? t(...WORDS[value]) : ''}</span>
    </fieldset>
  );
}
