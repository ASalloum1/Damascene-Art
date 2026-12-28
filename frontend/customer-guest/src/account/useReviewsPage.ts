import { errorText } from '../lib/answer';
import { photo, shop } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useTitle } from '../lib/title';
import { reviewFacts, type ReviewFacts } from './reviewFacts';
import { useMyReviews as useReviews } from './reviews';
import { MY_REVIEWS } from './words/reviews';

/**
 * `change` is where the review is changed, on the product's page. It is null when the shop no longer shows the product
 * (`gone`). A deleted one has no picture either, and its `name` says that it is gone.
 */
export type ReviewOfProduct = ReviewFacts & { key: string; name: string; gone: boolean; picture: string | null; change: string | null; changeLabel: string };
/** `order` is null for a rating that belongs to no order. It cannot be changed. */
export type RatingOfStore = ReviewFacts & { key: string; name: string; order: { number: string; to: string; label: string } | null };

/** Everything the customer rated, the newest first: products, and the store's service. Sets the browser's title. */
export function useReviewsPage() {
  const { t, lang } = useLang();
  useTitle(t(...MY_REVIEWS.title));
  const { data, failed, error, retry } = useReviews();
  // The answer has only the Arabic name, and does not say that the shop has hidden a product.
  const inStock = useLoad('pieces', shop.all).data, soldOut = useLoad('sold-out', shop.soldOut).data;
  const products = data?.product_reviews.map((review, i): ReviewOfProduct => {
    const { product } = review, shown = product && (inStock?.find(({ id }) => id === product.id) ?? soldOut?.find(({ id }) => id === product.id));
    const gone = !product || (inStock !== undefined && soldOut !== undefined && !shown), name = shown ? nameOf(shown, lang) : product?.name ?? t(...MY_REVIEWS.productGone);
    return {
      ...reviewFacts(review, data.rules, 'product', lang), key: String(product?.id ?? `gone-${i}`), name, gone,
      picture: product?.image ? photo(product.image) : null, change: gone ? null : `/products/${product.id}#your-review`, changeLabel: `${t(...MY_REVIEWS.editProduct)}: \u2068${name}\u2069`,
    };
  }) ?? [];
  const store = data?.store_reviews.map((review, i): RatingOfStore => {
    const { order } = review, number = order && `\u2066${order.order_number}\u2069`;
    return {
      ...reviewFacts(review, data.rules, 'store', lang), key: String(order?.id ?? `gone-${i}`), name: number ? `${t(...MY_REVIEWS.order)} ${number}` : t(...MY_REVIEWS.noOrder),
      order: order && { number: order.order_number, to: `/orders/${order.id}`, label: `${t(...MY_REVIEWS.viewOrder)} ${number}` },
    };
  }) ?? [];
  return {
    state: data ? (products.length || store.length ? 'some' as const : 'none' as const) : failed ? 'failed' as const : 'loading' as const,
    problem: !data && failed ? errorText(error, lang) : null, retry, products, store,
  };
}
