import { ArrowDown, ArrowUp } from 'lucide-react';
import { shortChange } from './overviewModel.mjs';
import s from './Change.module.css';

/** «↑ أعلى 12%»: an arrow and a word, so the colour is never alone. A dash where a percentage would say nothing. */
export default function Change({ change, english, empty = '—' }) {
  const words = shortChange(change, english);
  if (!words) return empty === null ? null : <span className={s.none}>{empty}</span>;
  const Arrow = words.way === 'less' ? ArrowDown : ArrowUp;
  return (
    <span className={s.change} data-way={words.way}>
      {words.way === 'same' ? null : <Arrow size={14} strokeWidth={2.25} aria-hidden="true" />}
      <span>{words.text}</span>
    </span>
  );
}
