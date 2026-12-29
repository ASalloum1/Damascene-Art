import type { ReactNode, Ref } from 'react';
import '../styles/sign-in.css';

type Props = {
  title: ReactNode; lines?: ReactNode[]; children?: ReactNode;
  /** Says the head aloud when it changes, for a page that answers by itself. */
  live?: boolean; head?: Ref<HTMLHeadingElement>;
  /** What hangs beside the words instead of the mirror. */
  beside?: ReactNode;
};

/** Every page on the way into an account: the words and the form, beside the mirror of the home page. */
export function AuthPage({ title, lines, children, live, head, beside }: Props) {
  return (
    <div className="auth">
      <div className="auth-in">
        <div className="auth-head" role={live ? 'status' : undefined}>
          <h1 ref={head} tabIndex={head ? -1 : undefined}>{title}</h1>
          {lines?.map((line, i) => line && <p key={i}>{line}</p>)}
        </div>
        {children}
      </div>
      {beside ?? <div className="auth-mirror" aria-hidden="true"><img src="/mirror/mirror-whole.webp" alt="" width={640} height={885} /></div>}
    </div>
  );
}
