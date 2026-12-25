import { Star } from 'lucide-react';
import { useState } from 'react';
import type { Review, Reviews } from '../lib/api';
import { counted, REVIEWS } from '../lib/count';
import { useLang } from '../lib/lang';

const FIRST = 6;

export function Stars({ value }: { value: number }) {
  const { t } = useLang();
  const shown = Math.round(value);
  return <span className="stars" role="img" aria-label={t(`${value} من 5`, `${value} out of 5`)}>{Array.from({ length: 5 }, (_, i) => <Star key={i} aria-hidden data-on={i < shown || undefined} />)}</span>;
}

/** What customers wrote, each on its own sheet: the stars, the words, then who and when. One look for the shop and for a product. */
export function ReviewSheets({ reviews }: { reviews: Review[] }) {
  const { t, lang } = useLang();
  const [all, setAll] = useState(false);
  const written = reviews.filter((one) => one.text?.trim());
  const day = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Damascus' });
  if (!written.length) return null;
  return (
    <div className="sheets">
      <ul>
        {(all ? written : written.slice(0, FIRST)).map((one, i) => {
          const reply = typeof one.reply === 'string' ? one.reply : one.reply?.text;
          return (
            <li key={`${one.author}${one.submitted_at}${i}`} className="sheet">
              <Stars value={one.rating} />
              <p className="sheet-words" dir="auto">{one.text}</p>
              <p className="sheet-who"><strong><bdi>{one.author ?? t('عميل', 'A customer')}</bdi></strong> {one.submitted_at && <time dateTime={one.submitted_at}>{day.format(new Date(one.submitted_at))}</time>}</p>
              {reply && <div className="sheet-reply"><p><bdi lang="en" translate="no">Damascene Art</bdi></p><p dir="auto">{reply}</p></div>}
            </li>
          );
        })}
      </ul>
      {!all && written.length > FIRST && <button className="outline" onClick={() => setAll(true)}>{t(`اعرض كل الآراء (${written.length})`, `Show all ${written.length} reviews`)}</button>}
    </div>
  );
}

/** The reviews of one product: its mark first, then the words. */
export function ProductReviews({ reviews: { summary, reviews } }: { reviews: Reviews }) {
  const { t, lang } = useLang();
  if (!summary.count || summary.average === null) return null;
  return (
    <section className="reviews" id="reviews">
      <div className="reviews-mark">
        <h2>{t('آراء العملاء', 'Customer reviews')}</h2>
        <p className="mark"><bdi>{summary.average}</bdi> <span>{t('من 5', 'out of 5')}</span></p>
        <Stars value={summary.average} />
        <p>{counted(summary.count, lang, REVIEWS, ['review', 'reviews'])}</p>
      </div>
      <ReviewSheets reviews={reviews} />
    </section>
  );
}
