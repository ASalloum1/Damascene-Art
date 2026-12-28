import type { CSSProperties, ReactNode } from 'react';
import type { ReviewFacts } from '../account/reviewFacts';
import { MY_REVIEWS } from '../account/words/reviews';
import { useLang } from '../lib/lang';
import '../styles/relief.css'; // .carved
import { Five } from './Five';

/** Where a review stands, then what the customer said, as large as its length allows. Everybody reads it: it has ink. Nobody else does yet: it is only carved. */
export function Said({ review: { stars, starsText, status, statusText, note, text, sent, reply }, children }: { review: ReviewFacts; children?: ReactNode }) {
  const ink = status === 'published' ? undefined : 'carved';
  // A few words in the other language stay beside their product. Longer ones are read from their own side.
  return (
    <>
      <p className="sd-state"><strong>{statusText}</strong>{note && <span>{note}</span>}</p>
      {text ? <blockquote className="sd-words" style={{ '--root': Math.sqrt(Math.max(12, text.length)).toFixed(1) } as CSSProperties}>{text.length < 70 ? <p className={ink}><bdi>{text}</bdi></p> : <p className={ink} dir="auto">{text}</p>}</blockquote> : <Five stars={stars} large />}
      <p className="sd-facts">{text && <Five stars={stars} />}<span>{starsText}</span>{sent && <time dateTime={sent.iso}>{sent.text}</time>}</p>
      <Reply of={reply} />
      {children}
    </>
  );
}

/** What the store answered. */
export function Reply({ of }: { of: ReviewFacts['reply'] }) {
  const { t } = useLang();
  return of && <div className="sd-reply"><p><strong>{t(...MY_REVIEWS.reply).replace('{store}', '\u2068Damascene Art\u2069')}</strong> {of.at && <time dateTime={of.at.iso}>{of.at.text}</time>}</p><p dir="auto">{of.text}</p></div>;
}
