import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useReviewsPage, type RatingOfStore, type ReviewOfProduct } from '../account/useReviewsPage';
import { MY_REVIEWS as WORDS } from '../account/words/reviews';
import { useLang } from '../lib/lang';
import { photoProps } from '../lib/picture';
import { surfaceStyle, useSurface } from '../lib/surface';
import { Help } from '../parts/Help';
import { Failed } from '../parts/States';
import '../styles/said.css';
import { Five } from './Five';
import { Reply, Said } from './Said';

/** What the customer said, large, each on the wall of the product it is about. What they said about the store is one quiet list at the end. */
export function MyReviews() {
  const { t } = useLang();
  const { state, problem, retry, products, store } = useReviewsPage();
  const title = <h1>{t(...WORDS.title)}</h1>;
  return (
    <div className="easy">
      {products.map((one, at) => <Band key={one.key} of={one} title={at === 0 && title} />)}
      <div className="sd" data-state={state}>
        {!products.length && (
          <header className="sd-head">
            {title}
            {state === 'loading' && <p role="status" aria-busy="true">{t('جارٍ تحميل تقييماتك…', 'Loading your reviews…')}</p>}
            {state === 'failed' && <Failed onRetry={retry}><strong>{t(...WORDS.error)}.</strong> {problem}</Failed>}
            {state === 'some' && <p><strong>{t(...WORDS.noProducts)}.</strong> {t(...WORDS.noProductsBody)}</p>}
            {state === 'none' && <><p><strong>{t(...WORDS.emptyAll)}.</strong> {t(...WORDS.emptyAllBody)} {t(...WORDS.noProductsBody)}</p><div className="sd-do"><Link className="solid" to="/orders">{t('إلى طلباتي', 'To my orders')}</Link><Link className="outline" to="/shop">{t('تصفّح المنتجات', 'Browse the products')}</Link></div></>}
          </header>
        )}
        {state === 'none' && <p className="sd-blank" aria-hidden="true"><span className="carved">{t('رأيك هنا', 'Your words here')}</span></p>}
        {state === 'some' && (
          <>
            {products.length > 0 && <p className="sd-more">{t('تريد أن تقيّم منتجاً آخر استلمته؟ افتحه من طلباتك.', 'Would you like to review another product you received? Open it from your orders.')} <Link className="link" to="/orders">{t('إلى طلباتي', 'To my orders')}</Link></p>}
            <section aria-labelledby="sd-store">
              <h2 id="sd-store">{t('عن تعاملك مع المتجر', 'About our service')}</h2>
              {store.length ? <ul className="sd-store">{store.map((one) => <OfStore key={one.key} of={one} />)}</ul> : <p className="sd-none"><strong>{t(...WORDS.noStore)}.</strong> {t(...WORDS.noStoreBody)}</p>}
            </section>
          </>
        )}
      </div>
      <Help />
    </div>
  );
}

/** Few words leave the wall to the photo; many words take it from the photo. */
const sizeOf = (text: string | null) => (!text || text.length < 60 ? 'few' : text.length < 220 ? 'some' : 'many');

/** One product across the whole width, on the ground it lies on in its photo. */
function Band({ of: { name, picture, change, changeLabel, ...review }, title }: { of: ReviewOfProduct; title: ReactNode }) {
  const { t } = useLang();
  const [gone, setGone] = useState(false), shown = gone ? null : picture, surface = useSurface(shown ?? undefined);
  const product = change?.split('#')[0], photo = shown && <img {...photoProps(shown, '(max-width: 900px) 100vw, 50vw', () => setGone(true))} alt="" width={1120} height={1400} loading={title ? 'eager' : 'lazy'} style={surface ? { objectPosition: `${Math.round(surface.x * 100)}% ${Math.round(surface.y * 100)}%` } : undefined} />;
  return (
    <div className="sd-band ground" style={surfaceStyle(surface)} data-words={sizeOf(review.text)} data-bare={!photo || undefined}>
      {title}
      {/* The name below is the link for the keyboard; a press on the photo opens the product too. */}
      {photo && (product ? <Link className="sd-photo" to={product} tabIndex={-1} aria-hidden="true">{photo}</Link> : <div className="sd-photo">{photo}</div>)}
      <article className="sd-said" aria-label={name}>
        <Said review={review}>
          <h2>{product ? <Link to={product}>{name}</Link> : name}</h2>
          {change ? <Link className="outline" to={change} aria-label={changeLabel}>{t(...WORDS.editProduct)}</Link> : <p className="sd-note">{t('لم يعد هذا المنتج في المتجر، فلا يمكن تعديل تقييمه.', 'This product is no longer in the shop, so its review cannot be changed.')}</p>}
        </Said>
      </article>
    </div>
  );
}

/** A rating of the service has no product to show: one line, and under it only what there is to say. */
function OfStore({ of: { name, order, stars, starsText, statusText, sent, text, note, reply } }: { of: RatingOfStore }) {
  return (
    <li>
      <h3>{order ? <Link to={order.to} aria-label={order.label}>{name}</Link> : name}</h3>
      <p className="sd-given"><Five stars={stars} /><span>{starsText}</span></p>
      <p><strong>{statusText}</strong></p>
      <p>{sent && <time dateTime={sent.iso}>{sent.text}</time>}</p>
      {(text || note || reply) && <div className="sd-under">{text && <blockquote>{text.length < 70 ? <p><bdi>{text}</bdi></p> : <p dir="auto">{text}</p>}</blockquote>}{note && <p className="sd-note">{note}</p>}<Reply of={reply} /></div>}
    </li>
  );
}
