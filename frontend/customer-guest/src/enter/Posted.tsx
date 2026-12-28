import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLang } from '../lib/lang';
import { inboxOf } from './inbox';

/** After an email was asked for: the way to it, and what to do when it does not come. */
export function Posted({ to, help, again, children }: { to?: string; help: string; again: ReactNode; children: ReactNode }) {
  const { t } = useLang(), inbox = inboxOf(to);
  return (
    <>
      {inbox && <a className="solid" href={inbox.href} target="_blank" rel="noreferrer"><ExternalLink aria-hidden /> {t(`افتح بريدك في ${inbox.name}`, `Open your mail in ${inbox.name}`)}</a>}
      <div className="en-late"><p>{help}</p>{again}</div>
      <nav className="auth-ways" aria-label={t('طرق أخرى', 'Other ways')}>{children}</nav>
    </>
  );
}
