// The review limits and periods the server sends with the review list (#96): the
// public reply's and the conversation's lengths, and the days before a review
// publishes itself. The board
// provides them, and the parts that apply them read them here; the email reply
// modal sits outside the board and takes the same rules as a prop.

import { createContext, useContext } from 'react';

export const ReviewRulesContext = createContext(null);

export function useReviewRules() {
  const rules = useContext(ReviewRulesContext);
  if (!rules) throw new Error('useReviewRules: the review list response carried no rules.');
  return rules;
}
