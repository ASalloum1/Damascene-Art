// Element E of #96: «تقييماتي». Two groups (product reviews, store reviews), each
// review with the status the customer can see and the store's public reply.
// Variants: ?variant=A tabs, B status ledger, C two columns.
//
// PROTOTYPE: data comes from PROTOTYPE_MY_REVIEWS (GET /api/customers/reviews/mine
// in production); ?state= picks filled, products only, empty, loading or error.
import { useId, useState } from 'react';
import { AlertCircle, ChevronDown, ImageIcon, PenLine, Receipt, ShoppingBag, Star } from 'lucide-react';
import { Button } from '../Button.jsx';
import { SectionHeader } from '../SectionHeader.jsx';
import { Skeleton } from '../Skeleton.jsx';
import { PrototypeBar } from '../prototype/PrototypeBar.jsx';
import { usePrototypeParam } from '../prototype/prototypeUrl.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { Stars, StatusNote, StatusPill, StoreReply } from './ReviewParts.jsx';
import { useReviewSurface } from './useReviewSurface.js';
import { HIDE_REASONS, STATUS_LABELS, formatDate, formatNumber, pick } from './reviewCopy.js';
import { PROTOTYPE_MY_REVIEWS } from './reviewsPrototypeData.js';
import styles from './MyReviews.module.css';

const VARIANTS = [
  { key: 'A', name: 'تبويبان', nameEn: 'Two tabs' },
  { key: 'B', name: 'سجلّ حسب الحالة', nameEn: 'Status ledger' },
  { key: 'C', name: 'عمودان متجاوران', nameEn: 'Two columns' },
];

const STATES = [
  { value: 'filled', ar: 'تقييمات من النوعين', en: 'Both kinds' },
  { value: 'products', ar: 'تقييمات منتجات فقط', en: 'Product reviews only' },
  { value: 'empty', ar: 'لا تقييمات', en: 'No reviews' },
  { value: 'loading', ar: 'جارٍ التحميل', en: 'Loading' },
  { value: 'error', ar: 'خطأ في التحميل', en: 'Load error' },
];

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
  all: { ar: 'الكل', en: 'All' },
  details: { ar: 'التفاصيل', en: 'Details' },
  noText: { ar: 'تقييم بالنجوم دون تعليق.', en: 'Star rating with no comment.' },
  noneWithStatus: { ar: 'لا تقييمات بهذه الحالة.', en: 'No reviews with this status.' },
};

function usePrototypeData(state) {
  if (state === 'loading') return { status: 'loading' };
  if (state === 'error') return { status: 'error' };
  if (state === 'empty') return { status: 'ready', data: { product_reviews: [], store_reviews: [] } };
  if (state === 'products') return { status: 'ready', data: { ...PROTOTYPE_MY_REVIEWS, store_reviews: [] } };
  return { status: 'ready', data: PROTOTYPE_MY_REVIEWS };
}

export function MyReviewsSlot({ onNavigate }) {
  const variant = usePrototypeParam('variant', 'A');
  const state = usePrototypeParam('state', 'filled');
  const { english, surfaceProps } = useReviewSurface();
  const result = usePrototypeData(state);
  const actions = {
    editProduct: (review) => onNavigate?.('product', { productId: review.product.id }),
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
        <Button variant="outline" size="sm" className="reviews-outline" onClick={() => window.location.reload()}>{pick(english, COPY.retry)}</Button>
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
  } else if (variant === 'B') {
    body = <VariantB data={result.data} english={english} actions={actions} />;
  } else if (variant === 'C') {
    body = <VariantC data={result.data} english={english} actions={actions} />;
  } else {
    body = <VariantA data={result.data} english={english} actions={actions} />;
  }

  return (
    <div {...surfaceProps} className={`${surfaceProps.className} ${styles.page}`}>
      <SectionHeader title={pick(english, COPY.title)} subtitle={pick(english, COPY.subtitle)} />
      {body}
      <PrototypeBar
        element="E"
        variants={VARIANTS}
        controls={[{ param: 'state', label: 'الحالة', labelEn: 'State', fallback: 'filled', options: STATES }]}
        notes={{
          A: { ar: 'تبويب لكل مجموعة مع العدد؛ كل تقييم بطاقة كاملة بنصه وحالته والردّ.', en: 'One tab per group with its count; each review is a full card with text, status and reply.' },
          B: { ar: 'مرشّح حالة يشمل المجموعتين، وسطر مختصر لكل تقييم يُفتح لعرض النص والردّ.', en: 'A status filter across both groups; one short line per review that opens to show text and reply.' },
          C: { ar: 'تقييمات المنتجات في العمود الرئيسي وتقييمات المتجر في عمود جانبي؛ تتتابع على الجوال.', en: 'Product reviews in the main column and store ratings in a side column; they stack on mobile.' },
        }}
        carryParams={['state']}
      />
    </div>
  );
}

/* ── Shared pieces ── */

function ProductThumb({ product, size = 64 }) {
  const [failed, setFailed] = useState(false);
  const src = product.image ? resolveImageUrl(product.image) : '';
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

function ReviewBody({ review, english }) {
  return (
    <>
      {review.text ? <p className={styles.text} dir="auto">{review.text}</p> : <p className={styles.noText}>{pick(english, COPY.noText)}</p>}
      {review.status !== 'published' ? <StatusNote status={review.status} reason={review.hidden_reason} english={english} /> : null}
      <StoreReply reply={review.reply} english={english} />
    </>
  );
}

function ProductReviewCard({ review, english, actions }) {
  return (
    <article className={styles.card} data-status={review.status}>
      <div className={styles.cardHead}>
        <ProductThumb product={review.product} />
        <div className={styles.cardTitleBlock}>
          <h3 className={styles.cardTitle} dir="auto">{review.product.name}</h3>
          <div className={styles.metaLine}>
            <Stars rating={review.rating} size={15} english={english} />
            <time dateTime={review.submitted_at}>{formatDate(english, review.submitted_at)}</time>
          </div>
        </div>
        <StatusPill status={review.status} english={english} />
      </div>
      <ReviewBody review={review} english={english} />
      <div className={styles.cardActions}>
        <Button variant="outline" size="sm" className="reviews-outline" icon={PenLine} onClick={() => actions.editProduct(review)}>{pick(english, COPY.editProduct)}</Button>
      </div>
    </article>
  );
}

function StoreReviewCard({ review, english, actions, compact = false }) {
  return (
    <article className={compact ? `${styles.card} ${styles.cardCompact}` : styles.card} data-status={review.status}>
      <div className={styles.cardHead}>
        <span className={styles.orderMark} aria-hidden="true"><Receipt size={compact ? 18 : 22} strokeWidth={1.6} /></span>
        <div className={styles.cardTitleBlock}>
          <h3 className={styles.cardTitle}>
            {pick(english, COPY.order)} <bdi>{review.order.order_number}</bdi>
          </h3>
          <div className={styles.metaLine}>
            <Stars rating={review.rating} size={15} english={english} />
            <time dateTime={review.submitted_at}>{formatDate(english, review.submitted_at)}</time>
          </div>
        </div>
        {compact ? null : <StatusPill status={review.status} english={english} />}
      </div>
      {compact ? <StatusPill status={review.status} english={english} /> : null}
      <ReviewBody review={review} english={english} />
      <div className={styles.cardActions}>
        <button type="button" className={styles.textLink} onClick={() => actions.viewOrder(review)}>{pick(english, COPY.viewOrder)}</button>
      </div>
    </article>
  );
}

/* ── Variant A: tabs ── */
function VariantA({ data, english, actions }) {
  const [tab, setTab] = useState('products');
  const baseId = useId();
  const tabs = [
    { key: 'products', label: COPY.products, count: data.product_reviews.length, icon: ShoppingBag },
    { key: 'store', label: COPY.store, count: data.store_reviews.length, icon: Receipt },
  ];

  function onKeyDown(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = tab === 'products' ? 'store' : 'products';
    setTab(event.key === 'Home' ? 'products' : event.key === 'End' ? 'store' : next);
    requestAnimationFrame(() => document.getElementById(`${baseId}-tab-${event.key === 'Home' ? 'products' : event.key === 'End' ? 'store' : next}`)?.focus());
  }

  const list = tab === 'products' ? data.product_reviews : data.store_reviews;
  return (
    <div className={styles.panel}>
      <div className={styles.tabs} role="tablist" aria-label={pick(english, COPY.title)} onKeyDown={onKeyDown}>
        {tabs.map(({ key, label, count, icon }) => {
          const TabIcon = icon;
          return (
            <button
              key={key}
              id={`${baseId}-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={tab === key}
              aria-controls={`${baseId}-panel`}
              tabIndex={tab === key ? 0 : -1}
              className={styles.tab}
              onClick={() => setTab(key)}
            >
              <TabIcon size={16} strokeWidth={1.8} aria-hidden="true" />
              {pick(english, label)}
              <span className={styles.count}>{formatNumber(english, count)}</span>
            </button>
          );
        })}
      </div>
      <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${tab}`} className={styles.tabPanel}>
        {list.length === 0 ? (
          <GroupEmpty english={english} kind={tab} actions={actions} />
        ) : (
          <ul className={styles.list}>
            {list.map((review) => (
              <li key={review.product?.id ?? `o${review.order.id}`}>
                {tab === 'products'
                  ? <ProductReviewCard review={review} english={english} actions={actions} />
                  : <StoreReviewCard review={review} english={english} actions={actions} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ── Variant B: status ledger ── */
function VariantB({ data, english, actions }) {
  const [status, setStatus] = useState('all');
  const all = [...data.product_reviews, ...data.store_reviews];
  const counts = { all: all.length, published: 0, pending: 0, hidden: 0 };
  for (const review of all) counts[review.status] += 1;
  const keep = (review) => status === 'all' || review.status === status;
  const products = data.product_reviews.filter(keep);
  const store = data.store_reviews.filter(keep);

  return (
    <div className={styles.ledgerWrap}>
      <div className={styles.filters} role="group" aria-label={english ? 'Filter by status' : 'تصفية حسب الحالة'}>
        {['all', 'published', 'pending', 'hidden'].map((key) => (
          <button
            key={key}
            type="button"
            className={styles.filter}
            data-status={key}
            aria-pressed={status === key}
            onClick={() => setStatus(key)}
            disabled={key !== 'all' && counts[key] === 0}
          >
            {pick(english, key === 'all' ? COPY.all : STATUS_LABELS[key])}
            <span className={styles.count}>{formatNumber(english, counts[key])}</span>
          </button>
        ))}
      </div>

      <LedgerGroup title={COPY.products} icon={ShoppingBag} english={english} empty={data.product_reviews.length === 0} kind="products" actions={actions}>
        {products.map((review) => (
          <LedgerRow
            key={review.product.id}
            review={review}
            english={english}
            lead={<ProductThumb product={review.product} size={40} />}
            title={<bdi dir="auto">{review.product.name}</bdi>}
            action={<Button variant="outline" size="sm" className="reviews-outline" icon={PenLine} onClick={() => actions.editProduct(review)}>{pick(english, COPY.editProduct)}</Button>}
          />
        ))}
        {data.product_reviews.length > 0 && products.length === 0 ? <p className={styles.muted}>{pick(english, COPY.noneWithStatus)}</p> : null}
      </LedgerGroup>

      <LedgerGroup title={COPY.store} icon={Receipt} english={english} empty={data.store_reviews.length === 0} kind="store" actions={actions}>
        {store.map((review) => (
          <LedgerRow
            key={review.order.id}
            review={review}
            english={english}
            lead={<span className={styles.orderMarkSm} aria-hidden="true"><Receipt size={18} strokeWidth={1.6} /></span>}
            title={<>{pick(english, COPY.order)} <bdi>{review.order.order_number}</bdi></>}
            action={<button type="button" className={styles.textLink} onClick={() => actions.viewOrder(review)}>{pick(english, COPY.viewOrder)}</button>}
          />
        ))}
        {data.store_reviews.length > 0 && store.length === 0 ? <p className={styles.muted}>{pick(english, COPY.noneWithStatus)}</p> : null}
      </LedgerGroup>
    </div>
  );
}

function LedgerGroup({ title, icon, english, empty, kind, actions, children }) {
  const GroupIcon = icon;
  return (
    <section className={styles.panel}>
      <h2 className={styles.groupTitle}>
        <GroupIcon size={18} strokeWidth={1.8} aria-hidden="true" />
        {pick(english, title)}
      </h2>
      {empty ? <GroupEmpty english={english} kind={kind} actions={actions} /> : <ul className={styles.ledger}>{children}</ul>}
    </section>
  );
}

function LedgerRow({ review, english, lead, title, action }) {
  const [open, setOpen] = useState(review.status === 'hidden');
  const detailsId = useId();
  return (
    <li className={styles.ledgerRow} data-open={open ? 'true' : 'false'}>
      <div className={styles.ledgerLine}>
        {lead}
        <span className={styles.ledgerTitle}>{title}</span>
        <Stars rating={review.rating} size={14} english={english} />
        <span className={styles.ledgerStatus}>
          <StatusPill status={review.status} english={english} />
          {review.status === 'hidden' ? (
            <span className={styles.ledgerReason}>{pick(english, HIDE_REASONS[review.hidden_reason])}</span>
          ) : null}
        </span>
        <time className={styles.ledgerDate} dateTime={review.submitted_at}>{formatDate(english, review.submitted_at)}</time>
        <button
          type="button"
          className={styles.expand}
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen((v) => !v)}
        >
          {pick(english, COPY.details)}
          <ChevronDown size={14} aria-hidden="true" className={open ? styles.chevronOpen : undefined} />
        </button>
      </div>
      {open ? (
        <div id={detailsId} className={styles.ledgerDetails}>
          <ReviewBody review={review} english={english} />
          <div className={styles.cardActions}>{action}</div>
        </div>
      ) : null}
    </li>
  );
}

/* ── Variant C: two columns ── */
function VariantC({ data, english, actions }) {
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
            {data.product_reviews.map((review) => (
              <li key={review.product.id}>
                <ProductReviewCard review={review} english={english} actions={actions} />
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
            {data.store_reviews.map((review) => (
              <li key={review.order.id}>
                <StoreReviewCard review={review} english={english} actions={actions} compact />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

