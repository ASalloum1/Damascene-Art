import { useRef, type KeyboardEvent } from 'react';
import { useLang } from '../lib/lang';
import { starsText } from './reviewFacts';
import { STAR_WORDS, YOUR_STARS } from './words/rate';

type Stars = 0 | 1 | 2 | 3 | 4 | 5;
/**
 * One to five stars as five radio buttons in a <fieldset>. The arrow keys follow the stars as they run: from the right in
 * Arabic, so the left arrow gives one more. `value` is 0 until one is chosen.
 */
export function useStarChoice({ value, onChange, name }: { value: number; onChange: (stars: number) => void; name: string }) {
  const { t, lang, dir } = useLang();
  const group = useRef<HTMLFieldSetElement>(null);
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
    /** `input` for each `<input type="radio">`, `text` is its name: «4 نجوم، جيد جداً». `lit`: as many as were chosen. */
    stars: ([1, 2, 3, 4, 5] as const).map((stars) => ({ stars, lit: stars <= value, text: starsText(stars, lang), input: { type: 'radio' as const, name, value: stars, checked: value === stars, onChange: () => onChange(stars) } })),
    /** «جيد جداً», or '' before a choice. The names of the stars say it too, so it is for the eye alone. */
    word: value ? t(...STAR_WORDS[value as Exclude<Stars, 0>]) : '',
  };
}
