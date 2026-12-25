import { CircleCheck, Clock3, EyeOff } from 'lucide-react';
import '../styles/review-state.css';
import type { ReviewStatus } from './reviewFacts';

const ICONS = { published: CircleCheck, pending: Clock3, hidden: EyeOff } satisfies Record<ReviewStatus, typeof EyeOff>;
/** Where a customer's own review stands. */
export function ReviewState({ status, text }: { status: ReviewStatus; text: string }) {
  const Icon = ICONS[status];
  return <span className="review-state" data-status={status}><Icon aria-hidden /> {text}</span>;
}
