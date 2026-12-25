import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLang } from '../lib/lang';
import { REQUEST_COPY } from './words/request';

/** Where the customer is in the form, and what they have said so far. */
export function Steps({ labels, step, said }: { labels: string[]; step: number; said: ReactNode[] }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  return (
    <nav className="rq-steps" aria-label={words.stepsLabel}>
      <p className="phone-only" aria-hidden="true">{words.stepOf(step + 1, labels.length)}</p>
      <ol>
        {labels.map((label, index) => (
          <li key={label} data-state={index < step ? 'done' : index === step ? 'now' : 'next'} aria-current={index === step ? 'step' : undefined}>
            <span className="rq-mark" aria-hidden="true">{index < step ? <Check /> : index + 1}</span>
            <span className="rq-step"><span>{label}</span>{index < step && said[index] && <span className="rq-said">{said[index]}</span>}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
