import { Link } from 'react-router';
import { useReviewsPage } from '../account/useReviewsPage';
import { MY_REVIEWS as WORDS } from '../account/words/reviews';
import { useLang } from '../lib/lang';
import { Help } from '../parts/Help';
import { Relief } from '../parts/Relief';
import { Failed } from '../parts/States';
import '../styles/said.css';
import { Said } from './Said';

/** What the customer said, large, around the product it is about. */
export function MyReviews() {
  const { t } = useLang();
  const { state, problem, retry, products, store } = useReviewsPage();
  return (
    <div className="easy">
      <div className="sd" data-state={state}>
        <header className="sd-head">
          <h1>{t(...WORDS.title)}</h1>
          {state === 'loading' && <p role="status" aria-busy="true">{t('جارٍ تحميل تقييماتك…', 'Loading your reviews…')}</p>}
          {state === 'failed' && <Failed onRetry={retry}><strong>{t(...WORDS.error)}.</strong> {problem}</Failed>}
          {state === 'some' && <><p>{t('تريد أن تقيّم منتجاً آخر استلمته؟ افتحه من طلباتك.', 'Would you like to review another product you received? Open it from your orders.')}</p><Link className="link" to="/orders">{t('إلى طلباتي', 'To my orders')}</Link></>}
          {state === 'none' && <><p><strong>{t(...WORDS.emptyAll)}.</strong> {t(...WORDS.emptyAllBody)} {t(...WORDS.noProductsBody)}</p><div className="sd-do"><Link className="solid" to="/orders">{t('إلى طلباتي', 'To my orders')}</Link><Link className="outline" to="/shop">{t('تصفّح المنتجات', 'Browse the products')}</Link></div></>}
        </header>
        {state === 'none' && <p className="sd-blank" aria-hidden="true"><span className="carved">{t('رأيك هنا', 'Your words here')}</span></p>}
        {state === 'some' && (
          <>
            <section aria-labelledby="sd-products">
              <h2 id="sd-products">{t('عن المنتجات', 'About the products')}</h2>
              {products.length ? <ul>{products.map(({ key, name, picture, change, changeLabel, ...review }) => (
                <li key={key} className="sd-one">
                  <figure>{picture && <div aria-hidden="true"><Relief src={picture} words={name} shown={1} small /></div>}<figcaption><h3>{change ? <Link to={change.split('#')[0]}>{name}</Link> : name}</h3></figcaption></figure>
                  <div className="sd-said"><Said review={review}>{change ? <Link className="link" to={change} aria-label={changeLabel}>{t(...WORDS.editProduct)}</Link> : <p className="sd-note">{t('لم يعد هذا المنتج في المتجر، فلا يمكن تعديل تقييمه.', 'This product is no longer in the shop, so its review cannot be changed.')}</p>}</Said></div>
                </li>
              ))}</ul> : <p className="sd-none"><strong>{t(...WORDS.noProducts)}.</strong> {t(...WORDS.noProductsBody)}</p>}
            </section>
            <section aria-labelledby="sd-store">
              <h2 id="sd-store">{t('عن تعاملك مع المتجر', 'About our service')}</h2>
              {store.length ? <ul>{store.map(({ key, name, order, ...review }) => (
                <li key={key} className="sd-one"><div className="sd-said"><h3>{order ? <Link to={order.to} aria-label={order.label}>{name}</Link> : name}</h3><Said review={review} /></div></li>
              ))}</ul> : <p className="sd-none"><strong>{t(...WORDS.noStore)}.</strong> {t(...WORDS.noStoreBody)}</p>}
            </section>
          </>
        )}
      </div>
      <Help />
    </div>
  );
}
