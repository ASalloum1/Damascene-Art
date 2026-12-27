import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/** Why what the customer asked for did not happen. It stands beside the button they pressed, and stays until the next try. */
export const Trouble = ({ children }: { children: ReactNode }) => (children ? <div className="trouble" role="alert"><CircleAlert aria-hidden /><div>{children}</div></div> : null);
