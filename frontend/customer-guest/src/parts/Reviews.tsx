import { useMemo, useState } from 'react';
import { countWords } from '@shared/countWords.mjs';
import { shop, type Review } from '../lib/api';
import { useLang } from '../lib/lang';
import { reload, useLoad } from '../lib/load';
import { Hung } from '../said/Hung';
import { Own } from '../said/Own';
import { ReviewBars } from './ReviewBars';
import { Stars } from './Stars';

const FIRST = 6;
/** With fewer reviews than this, the customer reads them all at once and bars would say nothing. */
const BARS_FROM = 5;

/** The first reviews of a list, and the button for the others. */
function FirstReviews({ reviews, total }: { reviews: Review[]; total: number }) {
  const { t } = useLang();
  const [opened, setOpened] = useState<Review[] | null>(null), all = opened === reviews;
  const shown = useMemo(() => (all ? reviews : reviews.slice(0, FIRST)), [all, reviews]);
  return (
    <>
      <Hung reviews={shown} besideMarks />
      {!all && reviews.length > FIRST && <button className="outline" onClick={() => setOpened(reviews)}>{total > reviews.length ? t(`اعرض أحدث الآراء (${reviews.length})`, `Show the newest ${reviews.length} reviews`) : t(`اعرض كل الآراء (${reviews.length})`, `Show all ${reviews.length} reviews`)}</button>}
    </>
  );
}

/** The reviews of one product: its mark first, then the words. The bars and the customer's own review are one line each here, in their own files. */
export function ProductReviews({ product }: { product: number }) {
  const { t, lang } = useLang();
  const everything = useLoad(`reviews:${product}`, () => shop.reviews(product));
  const [stars, setStars] = useState<number | null>(null);
  // The server looks through all the reviews for these stars, not only through the newest ones that are here.
  const chosen = useLoad(stars ? `reviews:${product}:${stars}` : null, () => shop.reviews(product, stars!));
  // The sheets hang on until the ones that were asked for are here.
  const now = (stars ? chosen : everything).data?.reviews;
  const [kept, setKept] = useState({ stars, reviews: now });
  if (now && now !== kept.reviews) setKept({ stars, reviews: now });
  if (!everything.data) return everything.failed ? <section className="reviews" id="reviews" data-empty><p className="notice" role="alert">{t('تعذّر تحميل التقييمات.', 'Could not load the reviews.')} <button className="link" onClick={everything.retry}>{t('حاول مجدداً', 'Try again')}</button></p></section> : null;

  const { summary } = everything.data;
  const rated = summary.count > 0 && summary.average !== null;
  return (
    <section className="reviews" id="reviews" data-empty={!rated || undefined}>
      <div className="reviews-mark">
        <h2>{t('آراء العملاء', 'Customer reviews')}</h2>
        {rated ? (
          <>
            <p className="mark"><bdi>{summary.average}</bdi> <span>{t('من 5', 'out of 5')}</span></p>
            <Stars value={summary.average!} />
            <p>{countWords('review', summary.count, lang)}</p>
          </>
        ) : <p>{t('لا تقييمات لهذا المنتج بعد. أول تقييم يكتبه عميل استلم هذا المنتج.', 'No reviews for this product yet. The first review will come from a customer who received this product.')}</p>}
        {summary.count >= BARS_FROM && <ReviewBars summary={summary} chosen={stars} onChoose={setStars} />}
        {rated && <p className="fine">{t('التقييمات من عملاء استلموا طلباتهم فقط، ونراجع كل تقييم وننشر الإيجابي والسلبي على السواء.', 'Reviews come only from customers who received their orders. We check every review and publish the positive and the negative alike.')}</p>}
        <Own product={product} onSent={() => reload(`reviews:${product}`)} />
      </div>
      {rated && (
        <div className="reviews-list" aria-busy={!now}>
          <p className="reviews-only" role="status">{stars && <>{t(`تقييمات ${countWords('star', stars, lang)} فقط`, `Only ${stars}-star reviews`)} <button className="link" onClick={() => setStars(null)}>{t('كل الآراء', 'All reviews')}</button></>}</p>
          {stars && chosen.failed ? <p role="alert">{t('تعذّر تحميل التقييمات.', 'Could not load the reviews.')} <button className="link" onClick={chosen.retry}>{t('حاول مجدداً', 'Try again')}</button></p>
            : <FirstReviews reviews={kept.reviews ?? []} total={kept.stars ? summary.distribution[kept.stars] : summary.count} />}
        </div>
      )}
    </section>
  );
}
