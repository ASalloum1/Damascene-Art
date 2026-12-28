import type { ReactNode, Ref } from 'react';
import { useLang } from '../lib/lang';
import { Relief } from '../parts/Relief';
import { Help } from '../parts/Help';
import { AuthPage } from '../sign-in/AuthPage';
import '../styles/enter.css';

type Props = {
  title: ReactNode; lines?: ReactNode[]; children?: ReactNode; live?: boolean; head?: Ref<HTMLHeadingElement>;
  /** How near the customer is to their account, from 0 to 1. The mirror of the sign-in page has that much of its colour; the rest is only carved. */
  near?: number;
  /** Stands there instead of the mirror. */
  beside?: ReactNode;
  /** The page answers by itself and has little to read: on a phone too the mirror stands under the words. */
  answers?: boolean;
  help?: string;
};
/** The pages around signing in: the frame of the sign-in page, whose mirror takes its colour on the way there. */
export function Enter({ near = 0, beside, help, answers, children, ...page }: Props) {
  const { t } = useLang();
  return (
    <div className="easy en" data-answers={answers || undefined}>
      <AuthPage {...page} beside={beside ?? <div className="en-mirror" aria-hidden="true"><Relief src="/mirror/mirror-whole.webp" ratio={640 / 885} shown={near} eager /></div>}>{children}</AuthPage>
      <Help>{help ?? t('اسألنا إن لم تستطع الدخول إلى حسابك.', 'Ask us if you cannot get into your account.')}</Help>
    </div>
  );
}
