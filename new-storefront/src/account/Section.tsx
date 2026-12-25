import type { ReactNode, Ref } from 'react';

/** One part of the account page: its name, a line about it, and what can be done with it. */
export function Section({ id, title, line, action, children, ref }: { id: string; title: string; line?: ReactNode; action?: ReactNode; children?: ReactNode; ref?: Ref<HTMLElement> }) {
  return (
    <section className="acct-part" aria-labelledby={id} ref={ref}>
      <header><div><h2 id={id}>{title}</h2>{line && <p>{line}</p>}</div>{action}</header>
      {children}
    </section>
  );
}
