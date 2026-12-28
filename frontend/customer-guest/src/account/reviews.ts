import { api, type MyReview, type ReviewRules } from '../lib/api';
import { mine, useLoad } from '../lib/load';
import { useSession } from '../lib/session';

/** A review can outlive its product or its order: then the server gives null for it. */
export type ProductReview = Omit<MyReview, 'reply'> & { product: { id: number; name: string; image: string | null } | null; reply: Reply };
export type StoreReview = Omit<MyReview, 'reply'> & { order: { id: number; order_number: string } | null; reply: Reply };
export type Reply = { text: string; replied_at: string | null } | null;
type MyReviews = { product_reviews: ProductReview[]; store_reviews: StoreReview[]; rules: ReviewRules };

/** Everything the customer rated: products, and the store's service. */
export const useMyReviews = () => useLoad(useSession().user ? mine('reviews') : null, () => api<{ data: MyReviews }>('/customers/reviews/mine').then(({ data }) => data), 0);
