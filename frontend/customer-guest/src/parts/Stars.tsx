import { Star } from 'lucide-react';
import type { Review } from '../lib/api';
import { useLang } from '../lib/lang';

export function Stars({ value }: { value: number }) {
  const { t } = useLang();
  const shown = Math.round(value);
  return <span className="stars" role="img" aria-label={t(`${value} من 5`, `${value} out of 5`)}>{Array.from({ length: 5 }, (_, i) => <Star key={i} aria-hidden data-on={i < shown || undefined} />)}</span>;
}

export function StoreReply({ reply }: { reply: Review['reply'] }) {
  const text = typeof reply === 'string' ? reply : reply?.text;
  return text ? <div className="sheet-reply"><p><bdi lang="en" translate="no">Damascene Art</bdi></p><p dir="auto">{text}</p></div> : null;
}
