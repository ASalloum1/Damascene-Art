import type { ReactNode } from 'react';
import { useLang } from '../lib/lang';

/** The head of a page: its name, one line about it, and what belongs beside it. */
export function PageHead({ title, children, side }: { title: ReactNode; children?: ReactNode; side?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1>{children && <div className="page-line">{children}</div>}</div>{side && <div className="page-side">{side}</div>}</header>;
}

/** What a page shows until its answer comes: the shape of what is coming, and a word for a screen reader. */
export function Waiting({ text, rows = 3 }: { text?: string; rows?: number }) {
  const { t } = useLang();
  return <div className="waiting" aria-busy="true"><p className="sr" role="status">{text ?? t('جارٍ التحميل…', 'Loading…')}</p>{Array.from({ length: rows }, (_, i) => <span key={i} aria-hidden="true" />)}</div>;
}

export function Failed({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  const { t } = useLang();
  return <div className="notice" role="alert"><p>{children}</p>{onRetry && <button className="solid" onClick={onRetry}>{t('إعادة المحاولة', 'Try again')}</button>}</div>;
}

export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="notice"><div className="notice-words">{children}</div>{action}</div>;
