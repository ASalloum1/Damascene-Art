// «تقييماتي» (#96, element E, owner-approved variant C: two columns). Product
// reviews and store ratings side by side (stacked on a phone), each with the
// status only its author sees, the reason when hidden, and the store's reply.
// Data: GET /api/customers/reviews/mine.
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ImageIcon, PenLine, Receipt, ShoppingBag, Star } from 'lucide-react';
import { useApi } from '../../context/apiContext.js';
import { fetchMyReviews } from '../../api/reviewsApi.js';
import { Button } from '../Button.jsx';
import { SectionHeader } from '../SectionHeader.jsx';
import { Skeleton } from '../Skeleton.jsx';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { Stars, StatusNote, StatusPill, StoreReply } from './ReviewParts.jsx';
import { useReviewSurface } from './useReviewSurface.js';
import { OWN_REVIEW_ID, formatDate, formatNumber, pick } from './reviewCopy.js';
import styles from './MyReviews.module.css';

const COPY = {
  title: { ar: 'تقييماتي', en: 'My reviews' },
  subtitle: { ar: 'تقييماتك للمنتجات وللمتجر، وأين وصل كل منها', en: 'Your reviews of products and of the store, and where each one stands' },
  products: { ar: 'تقييمات المنتجات', en: 'Product reviews' },
  store: { ar: 'تقييماتي للمتجر', en: 'Store ratings' },
  order: { ar: 'الطلب', en: 'Order' },
  editProduct: { ar: 'تعديل التقييم', en: 'Edit review' },
  viewOrder: { ar: 'عرض الطلب', en: 'View order' },
  noProducts: { ar: 'لم تقيّم أي منتج بعد', en: 'You have not reviewed a product yet' },
  noProductsBody: { ar: 'بعد استلام طلبك يمكنك تقييم كل منتج فيه من صفحته.', en: 'Once an order arrives, you can review each product in it from its page.' },
  noStore: { ar: 'لم تقيّم المتجر بعد', en: 'You have not rated the store yet' },
  noStoreBody: { ar: 'نسألك عن تجربتك بعد تسليم كل طلب، ويمكنك التقييم من «طلباتي».', en: 'We ask about your experience after each delivery; you can also rate from My orders.' },
  emptyAll: { ar: 'لا تقييمات بعد', en: 'No reviews yet' },
  emptyAllBody: { ar: 'تظهر هنا تقييماتك للمنتجات التي استلمتها ولتجربتك مع المتجر.', en: 'Your reviews of products you received and of your experience with the store appear here.' },
  shop: { ar: 'تصفّح المتجر', en: 'Browse the shop' },
  orders: { ar: 'طلباتي', en: 'My orders' },
  error: { ar: 'تعذّر تحميل تقييماتك', en: 'Your reviews could not be loaded' },
  errorBody: { ar: 'تحقق من اتصالك ثم أعد المحاولة.', en: 'Check your connection, then try again.' },
  retry: { ar: 'إعادة المحاولة', en: 'Try again' },
  noText: { ar: 'تقييم بالنجوم دون تعليق.', en: 'Star rating with no comment.' },
  // A review can outlive its product or order (older rows): the API sends null.
  productGone: { ar: 'منتج لم يعد متاحاً', en: 'A product no longer available' },
  noOrder: { ar: 'تقييمك للمتجر', en: 'Your store rating' },
};

export function MyReviewsSlot({ onNavigate }) {
  const { baseUrl, buildRequestInit } = useApi();
  const { english, surfaceProps } = useReviewSurface();
  const [result, setResult] = useState({ status: 'loading', data: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchMyReviews(baseUrl, buildRequestInit, controller.signal)
      .then((data) => setResult({ status: 'ready', data }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('MyReviewsSlot: my reviews request failed', { status: error?.status });
        setResult({ status: 'error', data: null });
      });
    return () => controller.abort();
  }, [attempt, baseUrl, buildRequestInit]);

  const retry = useCallback(() => {
    setResult({ status: 'loading', data: null });
    setAttempt((n) => n + 1);
  }, []);

  const actions = {
    editProduct: (review) => onNavigate?.('product', { productId: String(review.product.id) }, { hash: OWN_REVIEW_ID }),
    viewOrder: (review) => onNavigate?.('my-orders', { orderId: review.order.id }),
    shop: () => onNavigate?.('shop'),
    orders: () => onNavigate?.('my-orders'),
  };

  let body;
  if (result.status === 'loading') {
    body = (
      <div className={styles.panel} aria-busy="true">
        <Skeleton variant="card" count={3} />
      </div>
    );
  } else if (result.status === 'error') {
    body = (
      <div className={`${styles.panel} ${styles.errorPanel}`} role="alert">
        <AlertCircle size={28} strokeWidth={1.6} aria-hidden="true" />
        <p className={styles.emptyTitle}>{pick(english, COPY.error)}</p>
        <p>{pick(english, COPY.errorBody)}</p>
        <Button variant="outline" size="sm" className="reviews-outline" onClick={retry}>{pick(english, COPY.retry)}</Button>
      </div>
    );
  } else if (!result.data.product_reviews.length && !result.data.store_reviews.length) {
    body = (
      <div className={`${styles.panel} ${styles.emptyAll}`}>
        <Star size={40} strokeWidth={1.2} aria-hidden="true" />
        <p className={styles.emptyTitle}>{pick(english, COPY.emptyAll)}</p>
        <p>{pick(english, COPY.emptyAllBody)}</p>
        <div className={styles.emptyActions}>
          <Button variant="outline" size="sm" className="reviews-outline" onClick={actions.orders}>{pick(english, COPY.orders)}</Button>
          <Button variant="ghost" size="sm" onClick={actions.shop}>{pick(english, COPY.shop)}</Button>
        </div>
      </div>
    );
  } else {
    body = <ReviewColumns data={result.data} english={english} actions={actions} />;
  }

  return (
    <div {...surfaceProps} className={`${surfaceProps.className} ${styles.page}`}>
      <SectionHeader title={pick(english, COPY.title)} subtitle={pick(english, COPY.subtitle)} />
      {body}
    </div>
  );
}

function ProductThumb({ product, size = 64 }) {
  const [failed, setFailed] = useState(false);
  const src = product?.image ? resolveImageUrl(product.image) : '';
  return (
    <span className={styles.thumb} style={{ width: size, height: size }}>
      {src && !failed ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <ImageIcon size={Math.round(size / 2.6)} strokeWidth={1.4} aria-hidden="true" />
      )}
    </span>
  );
}

function GroupEmpty({ english, kind, actions }) {
  return (
    <div className={styles.groupEmpty}>
      <p className={styles.groupEmptyTitle}>{pick(english, kind === 'products' ? COPY.noProducts : COPY.noStore)}</p>
      <p>{pick(english, kind === 'products' ? COPY.noProductsBody : COPY.noStoreBody)}</p>
      <Button variant="outline" size="sm" className="reviews-outline" onClick={kind === 'products' ? actions.shop : actions.orders}>
        {pick(english, kind === 'products' ? COPY.shop : COPY.orders)}
      </Button>
    </div>
  );
}

function ReviewBody({ review, rules, english }) {
  return (
    <>
      {review.text ? <p className={styles.text} dir="auto">{review.text}</p> : <p className={styles.noText}>{pick(english, COPY.noText)}</p>}
      {review.status !== 'published' ? <StatusNote status={review.status} reason={review.hidden_reason} rules={rules} english={english} /> : null}
      <StoreReply reply={review.reply} english={english} />
    </>
  );
}

function ProductReviewCard({ review, rules, english, actions }) {
  return (
    <article className={styles.card} data-status={review.status}>
      <div className={styles.cardHead}>
        <ProductThumb product={review.product} />
        <div className={styles.cardTitleBlock}>
          <h3 className={styles.cardTitle}>{review.product?.name != null ? <bdi>{review.product.name}</bdi> : pick(english, COPY.productGone)}</h3>
          <div className={styles.metaLine}>
            <Stars rating={review.rating} size={15} english={english} />
            <time dateTime={review.submitted_at}>{formatDate(english, review.submitted_at)}</time>
          </div>
        </div>
        <StatusPill status={review.status} english={english} />
      </div>
      <ReviewBody review={review} rules={rules} english={english} />
      {review.product ? (
        <div className={styles.cardActions}>
          <Button variant="outline" size="sm" className="reviews-outline" icon={PenLine} onClick={() => actions.editProduct(review)}>{pick(english, COPY.editProduct)}</Button>
        </div>
      ) : null}
    </article>
  );
}

function StoreReviewCard({ review, rules, english, actions }) {
  return (
    <article className={`${styles.card} ${styles.cardCompact}`} data-status={review.status}>
      <div className={styles.cardHead}>
        <span className={styles.orderMark} aria-hidden="true"><Receipt size={18} strokeWidth={1.6} /></span>
        <div className={styles.cardTitleBlock}>
          <h3 className={styles.cardTitle}>
            {review.order ? <>{pick(english, COPY.order)} <bdi dir="ltr">{review.order.order_number}</bdi></> : pick(english, COPY.noOrder)}
          </h3>
          <div className={styles.metaLine}>
            <Stars rating={review.rating} size={15} english={english} />
            <time dateTime={review.submitted_at}>{formatDate(english, review.submitted_at)}</time>
          </div>
        </div>
      </div>
      <StatusPill status={review.status} english={english} />
      <ReviewBody review={review} rules={rules} english={english} />
      {review.order ? (
        <div className={styles.cardActions}>
          <button type="button" className={styles.textLink} onClick={() => actions.viewOrder(review)}>{pick(english, COPY.viewOrder)}</button>
        </div>
      ) : null}
    </article>
  );
}

function ReviewColumns({ data, english, actions }) {
  return (
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="my-product-reviews">
        <h2 className={styles.groupTitle} id="my-product-reviews">
          <ShoppingBag size={18} strokeWidth={1.8} aria-hidden="true" />
          {pick(english, COPY.products)}
          <span className={styles.count}>{formatNumber(english, data.product_reviews.length)}</span>
        </h2>
        {data.product_reviews.length === 0 ? (
          <GroupEmpty english={english} kind="products" actions={actions} />
        ) : (
          <ul className={styles.list}>
            {data.product_reviews.map((review, index) => (
              <li key={review.product?.id ?? `gone-${index}`}>
                <ProductReviewCard review={review} rules={data.rules} english={english} actions={actions} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={`${styles.panel} ${styles.sidePanel}`} aria-labelledby="my-store-reviews">
        <h2 className={styles.groupTitle} id="my-store-reviews">
          <Receipt size={18} strokeWidth={1.8} aria-hidden="true" />
          {pick(english, COPY.store)}
          <span className={styles.count}>{formatNumber(english, data.store_reviews.length)}</span>
        </h2>
        {data.store_reviews.length === 0 ? (
          <GroupEmpty english={english} kind="store" actions={actions} />
        ) : (
          <ul className={styles.list}>
            {data.store_reviews.map((review, index) => (
              <li key={review.order?.id ?? `no-order-${index}`}>
                <StoreReviewCard review={review} rules={data.rules} english={english} actions={actions} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
