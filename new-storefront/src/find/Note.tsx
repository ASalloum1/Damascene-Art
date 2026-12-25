import type { ReactNode } from 'react';

type Props = { title: ReactNode; children?: ReactNode; /** An alert interrupts, a status waits its turn. */ role?: 'alert' | 'status'; actions?: ReactNode };

/** What a page says when it has nothing to show: a title, a line, and the ways on. */
export const Note = ({ title, children, role, actions }: Props) => (
  <div className="seek-note" role={role}><h2>{title}</h2>{children && <p>{children}</p>}{actions && <div className="seek-ways">{actions}</div>}</div>
);
