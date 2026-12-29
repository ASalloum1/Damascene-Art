import { useRef, useState, type KeyboardEvent } from 'react';
import { useLang } from '../lib/lang';
import { starsText } from './reviewFacts';
import { STAR_WORDS, YOUR_STARS } from './words/rate';

type Stars = 0 | 1 | 2 | 3 | 4 | 5;
/**
 * One to five stars as five radio buttons in a <fieldset>. The arrow keys follow the stars as they run: from the right in
 * Arabic, so the left arrow gives one more. `value` is 0 until one is chosen. The star under the pointer is
 * filled together with all before it, and what was chosen shows again when the pointer leaves. The keyboard chooses as it moves.
 */
export function useStarChoice({ value, onChange, name }: { value: number; onChange: (stars: number) => void; name: string }) {
  const { t, lang, dir } = useLang();
  const group = useRef<HTMLFieldSetElement>(null);
  const [under, setUnder] = useState(0);
  const shown = under || value;
  const onKeyDown = (event: KeyboardEvent) => {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight', back = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const by = event.key === 'ArrowUp' || event.key === forward ? 1 : event.key === 'ArrowDown' || event.key === back ? -1 : 0;
    if (!by) return;
    event.preventDefault();
    const stars = Math.min(5, Math.max(1, value + by));
    onChange(stars);
    group.current?.querySelector<HTMLInputElement>(`input[value='${stars}']`)?.focus();
  };
  return {
    /** For the <fieldset>, whose <legend> says `label`. */
    group, onKeyDown, label: t(...YOUR_STARS),
    /** For what holds the five stars. */
    row: { onPointerLeave: () => setUnder(0) },
    /** `input` for each `<input type="radio">`, `text` is its name: «4 نجوم، جيد جداً». `lit`: this star is filled now. */
    stars: ([1, 2, 3, 4, 5] as const).map((stars) => ({
      stars, lit: stars <= shown, text: starsText(stars, lang), label: { onPointerEnter: () => setUnder(stars) },
      input: { type: 'radio' as const, name, value: stars, checked: value === stars, onChange: () => onChange(stars) },
    })),
    /** «جيد جداً» for the stars that are filled, or '' without any. The names of the stars say it too, so it is for the eye alone. */
    word: shown ? t(...STAR_WORDS[shown as Exclude<Stars, 0>]) : '',
  };
}
