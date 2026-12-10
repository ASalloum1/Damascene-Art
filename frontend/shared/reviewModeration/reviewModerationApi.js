// The board's `api`: each app passes its own review calls, and both start the private
// conversation through the shared staff support endpoint, linked to the review (ADR 0031).

import { startSupportConversation } from '../internalMessagingApi.mjs';

const LINKED_TYPE = { product: 'product_review', customer: 'store_rating' };

/**
 * @param {{
 *   updateStatus: (source, id, { status, reason }) => Promise<{ review }>,
 *   savePublicReply: (source, id, { text }) => Promise<{ review }>,
 *   removePublicReply: (source, id) => Promise<{ review }>,
 *   events: (source, id, signal) => Promise<{ events }>,
 * }} calls
 */
export function createReviewModerationApi(calls) {
  return {
    ...calls,
    async startConversation(review, { subject, body }) {
      const data = await startSupportConversation({
        customerUserId: review.customer_user_id,
        subject,
        body,
        linkedType: LINKED_TYPE[review.source],
        linkedId: review.id,
      });
      const conversation = data?.conversation;
      if (!conversation?.id) throw new Error('The new conversation came back without an id.');
      return {
        review: {
          ...review,
          support_conversation: {
            id: conversation.id,
            status: conversation.status,
            last_message_at: conversation.last_message_at ?? null,
          },
        },
      };
    },
  };
}
