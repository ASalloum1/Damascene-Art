import type { ReactNode } from 'react';
import { AuthPage } from './AuthPage';
import type { EmailedLink as Link } from './useEmailedLink';

/** What the page behind an emailed link says, with what it offers after each answer. */
export function EmailedLink<Answer extends string>({ link: { head, state, title, line, again }, retry, answers }: { link: Link<Answer>; retry: string; answers: Record<Answer, ReactNode> }) {
  return (
    <AuthPage live head={head} title={title} lines={[line]}>
      {again ? <button className="solid" onClick={again}>{retry}</button> : state === 'working' || state === 'failed' ? null : answers[state]}
    </AuthPage>
  );
}
