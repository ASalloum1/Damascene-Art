import { Star } from 'lucide-react';
import type { Reviews } from '../lib/api';
import { counted, REVIEWS, STARS } from '../lib/count';
import { useLang } from '../lib/lang';

/** How many reviews gave each number of stars. A press on a bar shows only those reviews, a second press shows all again. */
export function ReviewBars({ summary, chosen, onChoose }: { summary: Reviews['summary']; chosen: number | null; onChoose: (stars: number | null) => void }) {
  const { t, lang } = useLang();
  return (
    <ul className="bars" data-chosen={chosen ? true : undefined} aria-label={t('التقييمات حسب عدد النجوم', 'Reviews by number of stars')}>
      {[5, 4, 3, 2, 1].map((stars) => {
        const count = summary.distribution[stars] ?? 0;
        return (
          <li key={stars}>
            <button aria-pressed={chosen === stars} disabled={!count} onClick={() => onChoose(chosen === stars ? null : stars)}>
              <span aria-hidden="true">{stars}</span><Star aria-hidden /><i style={{ '--share': count / summary.count } as React.CSSProperties} /><span aria-hidden="true">{count}</span>
              <span className="sr">{counted(stars, lang, STARS, ['star', 'stars'])}{t('، ', ', ')}{counted(count, lang, REVIEWS, ['review', 'reviews'])}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
