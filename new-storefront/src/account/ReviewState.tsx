import { CircleCheck, Clock3, EyeOff } from 'lucide-react';
import type { MyReview, ReviewRules } from '../lib/api';
import { useLang } from '../lib/lang';
import '../styles/review-state.css';

const STATES = {
  published: { Icon: CircleCheck, words: ['منشور', 'Published'] },
  pending: { Icon: Clock3, words: ['بانتظار المراجعة', 'Waiting for review'] },
  hidden: { Icon: EyeOff, words: ['مخفي', 'Hidden'] },
} satisfies Record<MyReview['status'], { Icon: typeof EyeOff; words: [string, string] }>;
const REASONS: Record<string, [ar: string, en: string]> = {
  abuse: ['إساءة', 'Abusive language'], personal_data: ['بيانات شخصية', 'Personal data'], off_topic: ['خارج الموضوع', 'Off-topic'],
  spam: ['إعلان أو رسائل مزعجة', 'Ads or spam'], fake: ['تقييم مزيف', 'Fake review'],
};

/** Where a customer's own review stands. Only they see it. A state this page does not know is not published yet. */
export function ReviewState({ status }: { status: string }) {
  const { t } = useLang();
  const { Icon, words: [ar, en] } = STATES[status as MyReview['status']] ?? STATES.pending;
  return <span className="review-state" data-status={status}><Icon aria-hidden /> {t(ar, en)}</span>;
}

/** What happens next with a review that nobody else sees yet, or any more. */
export function ReviewNote({ review: { status, hidden_reason }, rules }: { review: Pick<MyReview, 'status' | 'hidden_reason'>; rules: ReviewRules }) {
  const { t } = useLang();
  if (status === 'published') return null;
  const reason = REASONS[hidden_reason ?? ''] ?? ['مخالفة سياسة التقييمات', 'A breach of the review policy'];
  return (
    <p className="own-note">
      {status === 'pending'
        ? t(`نراجع تقييمك خلال ${rules.decision_hours} ساعة، وإن لم نبتّ فيه خلال ${rules.auto_publish_days} أيام يُنشر تلقائياً. تعديله يعيده إلى المراجعة من جديد.`, `We check your review within ${rules.decision_hours} hours. If we have not decided within ${rules.auto_publish_days} days, it is published automatically. Editing it sends it back for review.`)
        : t(`أخفينا تقييمك لهذا السبب: «${reason[0]}». لم نغيّر شيئاً من نصك، ويمكنك تعديله وإرساله من جديد.`, `We hid your review for this reason: “${reason[1]}”. We did not change your text. You can edit it and send it again.`)}
    </p>
  );
}
