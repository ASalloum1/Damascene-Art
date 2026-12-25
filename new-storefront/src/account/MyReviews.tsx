import { PenLine } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { photo, type ReviewRules } from '../lib/api';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { Stars } from '../parts/Stars';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import '../styles/account-pages.css';
import '../styles/my-reviews.css';
import { ReviewNote, ReviewState } from './ReviewState';
import { useMyReviews, type ProductReview, type Reply, type StoreReview } from './reviews';
import { MY_REVIEWS as WORDS } from './words/reviews';

/** Everything the customer rated, each on the paper it has in the shop, with what only they may know: where it stands. */
export function MyReviews() {
  const { t } = useLang();
  useTitle(t(...WORDS.title));
  const { data, failed, retry } = useMyReviews();
  const toShop = <Link className="outline" to="/shop">{t(...WORDS.shop)}</Link>, toOrders = <Link className="outline" to="/orders">{t(...WORDS.orders)}</Link>;
  return (
    <div className="page acct-page">
      <PageHead title={t(...WORDS.title)}>{t(...WORDS.subtitle)}</PageHead>
      {!data ? (failed ? <Failed onRetry={retry}><strong>{t(...WORDS.error)}</strong><br />{t(...WORDS.errorBody)}</Failed> : <Waiting />)
        : !data.product_reviews.length && !data.store_reviews.length
          ? <Empty action={<div className="rated-ways">{toOrders} {toShop}</div>}><strong>{t(...WORDS.emptyAll)}</strong><p>{t(...WORDS.emptyAllBody)}</p></Empty>
          : (
            <div className="rated">
              <Group id="rated-products" title={t(...WORDS.products)} count={data.product_reviews.length} empty={<Empty action={toShop}><strong>{t(...WORDS.noProducts)}</strong><p>{t(...WORDS.noProductsBody)}</p></Empty>}>
                {data.product_reviews.map((review, i) => <li key={review.product?.id ?? `gone-${i}`}><Product review={review} rules={data.rules} /></li>)}
              </Group>
              <Group id="rated-store" title={t(...WORDS.store)} count={data.store_reviews.length} empty={<Empty action={toOrders}><strong>{t(...WORDS.noStore)}</strong><p>{t(...WORDS.noStoreBody)}</p></Empty>}>
                {data.store_reviews.map((review, i) => <li key={review.order?.id ?? `gone-${i}`}><Store review={review} rules={data.rules} /></li>)}
              </Group>
            </div>
          )}
    </div>
  );
}

function Group({ id, title, count, empty, children }: { id: string; title: string; count: number; empty: ReactNode; children: ReactNode }) {
  return <section aria-labelledby={id}><h2 id={id}>{title}{count > 0 && <> <small>{count}</small></>}</h2>{count ? <ul>{children}</ul> : empty}</section>;
}

function Product({ review, rules }: { review: ProductReview; rules: ReviewRules }) {
  const { t } = useLang();
  const { product } = review;
  return (
    <article className="sheet rated-product" data-bare={!product?.image || undefined}>
      {product?.image && <img src={photo(product.image)} alt="" width={112} height={140} loading="lazy" onError={(event) => { event.currentTarget.dataset.gone = ''; }} />}
      <div>
        <h3>{product ? <bdi>{product.name}</bdi> : t(...WORDS.productGone)}</h3>
        <Body review={review} rules={rules} />
        {product && <Link className="quiet" to={`/products/${product.id}#your-review`}><PenLine aria-hidden /> {t(...WORDS.editProduct)}<span className="sr">: {product.name}</span></Link>}
      </div>
    </article>
  );
}

function Store({ review, rules }: { review: StoreReview; rules: ReviewRules }) {
  const { t } = useLang();
  const { order } = review;
  return (
    <article className="sheet">
      <div>
        <h3>{order ? <>{t(...WORDS.order)} <bdi dir="ltr">{order.order_number}</bdi></> : t(...WORDS.noOrder)}</h3>
        <Body review={review} rules={rules} />
        {order && <Link className="link" to={`/orders/${order.id}`}>{t(...WORDS.viewOrder)}<span className="sr"> {order.order_number}</span></Link>}
      </div>
    </article>
  );
}

function Body({ review, rules }: { review: ProductReview | StoreReview; rules: ReviewRules }) {
  const { t, lang } = useLang();
  return (
    <>
      <p className="own-state"><Stars value={review.rating} /> <ReviewState status={review.status} /></p>
      {review.text ? <p className="own-text" dir="auto">{review.text}</p> : <p>{t(...WORDS.noText)}</p>}
      <time dateTime={review.submitted_at ?? undefined}>{dayOf(review.submitted_at, lang)}</time>
      <ReviewNote review={review} rules={rules} />
      {review.reply && <Answer reply={review.reply} />}
    </>
  );
}

function Answer({ reply }: { reply: NonNullable<Reply> }) {
  const { t, lang } = useLang();
  const [before, after] = t(...WORDS.reply).split('{store}');
  return (
    <div className="sheet-reply">
      <p><span>{before}<bdi lang="en" translate="no">Damascene Art</bdi>{after}</span> <time dateTime={reply.replied_at ?? undefined}>{dayOf(reply.replied_at, lang)}</time></p>
      <p dir="auto">{reply.text}</p>
    </div>
  );
}
