import { useState } from 'react';
import { shop, type Review } from '../lib/api';
import { counted, REVIEWS, STARS } from '../lib/count';
import { useLang } from '../lib/lang';
import { reload, useLoad } from '../lib/load';
import { useStack } from '../lib/stack';
import { OwnReview } from './OwnReview';
import { ReviewBars } from './ReviewBars';
import { Stars, StoreReply } from './Stars';

const FIRST = 6;
/** With fewer reviews than this, the customer reads them all at once and bars would say nothing. */
const BARS_FROM = 5;

/** What customers wrote, each on its own sheet: the stars, the words, then who and when. One look for the shop and for a product. */
export function ReviewSheets({ reviews, total = reviews.length }: { reviews: Review[]; total?: number }) {
  const { t, lang } = useLang();
  const [all, setAll] = useState(false);
  const list = useStack<HTMLUListElement>();
  const day = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Damascus' });
  return (
    <div className="sheets">
      <ul ref={list}>
        {(all ? reviews : reviews.slice(0, FIRST)).map((one, i) => (
          <li key={`${one.author}${one.submitted_at}${i}`} className="sheet">
            <Stars value={one.rating} />
            {one.text?.trim() && <p className="sheet-words" dir="auto">{one.text}</p>}
            <p className="sheet-who"><strong><bdi>{one.author ?? t('عميل', 'A customer')}</bdi></strong> {one.submitted_at && <time dateTime={one.submitted_at}>{day.format(new Date(one.submitted_at))}</time>}</p>
            <StoreReply reply={one.reply} />
          </li>
        ))}
      </ul>
      {!all && reviews.length > FIRST && <button className="outline" onClick={() => setAll(true)}>{total > reviews.length ? t(`اعرض أحدث الآراء (${reviews.length})`, `Show the newest ${reviews.length} reviews`) : t(`اعرض كل الآراء (${reviews.length})`, `Show all ${reviews.length} reviews`)}</button>}
    </div>
  );
}

/** The reviews of one product: its mark first, then the words. The bars and the customer's own review are one line each here, in their own files. */
export function ProductReviews({ product }: { product: number }) {
  const { t, lang } = useLang();
  const everything = useLoad(`reviews:${product}`, () => shop.reviews(product));
  const [stars, setStars] = useState<number | null>(null);
  // The server looks through all the reviews for these stars, not only through the newest ones that are here.
  const chosen = useLoad(stars ? `reviews:${product}:${stars}` : null, () => shop.reviews(product, stars!));
  if (!everything.data) return everything.failed ? <section className="reviews" id="reviews" data-empty><p className="notice" role="alert">{t('تعذّر تحميل التقييمات.', 'Could not load the reviews.')} <button className="link" onClick={everything.retry}>{t('حاول مجدداً', 'Try again')}</button></p></section> : null;

  const { summary, reviews } = everything.data;
  const rated = summary.count > 0 && summary.average !== null;
  const shown = stars ? chosen.data?.reviews : reviews;
  return (
    <section className="reviews" id="reviews" data-empty={!rated || undefined}>
      <div className="reviews-mark">
        <h2>{t('آراء العملاء', 'Customer reviews')}</h2>
        {rated ? (
          <>
            <p className="mark"><bdi>{summary.average}</bdi> <span>{t('من 5', 'out of 5')}</span></p>
            <Stars value={summary.average!} />
            <p>{counted(summary.count, lang, REVIEWS, ['review', 'reviews'])}</p>
          </>
        ) : <p>{t('لا تقييمات لهذا المنتج بعد. أول تقييم يكتبه عميل استلم هذا المنتج.', 'No reviews for this product yet. The first review will come from a customer who received this product.')}</p>}
        {summary.count >= BARS_FROM && <ReviewBars summary={summary} chosen={stars} onChoose={setStars} />}
        {rated && <p className="fine">{t('التقييمات من عملاء استلموا طلباتهم فقط، ونراجع كل تقييم وننشر الإيجابي والسلبي على السواء.', 'Reviews come only from customers who received their orders. We check every review and publish the positive and the negative alike.')}</p>}
        <OwnReview product={product} onSent={() => reload(`reviews:${product}`)} />
      </div>
      {rated && (
        <div className="reviews-list" aria-busy={!shown}>
          <p className="reviews-only" role="status">{stars && <>{t(`تقييمات ${counted(stars, lang, STARS, ['star', 'stars'])} فقط`, `Only ${stars}-star reviews`)} <button className="link" onClick={() => setStars(null)}>{t('كل الآراء', 'All reviews')}</button></>}</p>
          {stars && chosen.failed ? <p role="alert">{t('تعذّر تحميل التقييمات.', 'Could not load the reviews.')} <button className="link" onClick={chosen.retry}>{t('حاول مجدداً', 'Try again')}</button></p>
            : <ReviewSheets key={shown ? stars : 'wait'} reviews={shown ?? reviews} total={stars ? summary.distribution[stars] : summary.count} />}
        </div>
      )}
    </section>
  );
}
