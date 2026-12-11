import { MyReviewsSlot } from '../components/reviews/MyReviews.jsx';

// «تقييماتي»: the customer's product reviews and store ratings, each with the
// status only they see (GET /api/customers/reviews/mine, ADR 0031).
export function MyReviewsPage({ onNavigate }) {
  return <MyReviewsSlot onNavigate={onNavigate} />;
}

export default MyReviewsPage;
