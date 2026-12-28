import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/** What went wrong with the whole form, inside the form. It is read aloud when it appears. */
export const Trouble = ({ children }: { children: ReactNode }) => <div role="alert">{children && <p className="trouble"><CircleAlert aria-hidden /> <span>{children}</span></p>}</div>;
