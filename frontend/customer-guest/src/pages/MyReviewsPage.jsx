import { MyReviewsSlot } from '../components/reviews/MyReviews.jsx';

// #96 prototype: «تقييماتي» shows the customer's product reviews and store ratings
// with their visible status. The variants switch with ?variant= (see MyReviews.jsx).
// The previous page listed GET /api/customers/carts/rate-feedbacks; the
// implementation wires GET /api/customers/reviews/mine instead.
export function MyReviewsPage({ onNavigate }) {
  return <MyReviewsSlot onNavigate={onNavigate} />;
}

export default MyReviewsPage;
