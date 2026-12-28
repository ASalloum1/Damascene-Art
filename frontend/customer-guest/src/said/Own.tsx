import { CircleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { useProductReview, useProductReviewForm } from '../account/useProductReview';
import { PRODUCT_REVIEW as WORDS } from '../account/words/rate';
import { useLang } from '../lib/lang';
import { Words } from '../parts/Field';
import '../styles/said.css';
import { StarChoice } from './Five';
import { Said } from './Said';

/** On a product's page: the customer's own review of it, or the way to write one. It stands on the wall of the page, the others' on their sheets. */
export function Own({ product, onSent }: { product: number; onSent: () => void }) {
  const { t } = useLang();
  const { state, retry, asked, from, review, justSent, changeControl, sentPlace, write, form } = useProductReview(product, onSent);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asked) return;
    area.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    area.current?.focus({ preventScroll: true }); // the keyboard goes on from here too
  }, [asked]);
  return (
    <div className="sd-own easy" id="your-review" ref={area} tabIndex={-1}>
      <h3>{t(...WORDS[review || state === 'loading' || state === 'failed' ? 'yours' : 'write'])}</h3>
      {state === 'loading' && <p role="status">{t(...WORDS.wait)}</p>}
      {state === 'failed' && <p role="alert">{t(...WORDS.loadError)} <button type="button" className="link" onClick={retry}>{t(...WORDS.retry)}</button></p>}
      {state === 'guest' && <><p>{t(...WORDS.guest)}</p><Link className="outline" to="/login" state={from}>{t(...WORDS.signIn)}</Link></>}
      {state === 'notReceived' && <p>{t(...WORDS.notReceived)}</p>}
      {state === 'none' && <><p>{t('استلمت هذا المنتج، فرأيك فيه يفيد من يفكر في شرائه.', 'You received this product, so your words help whoever is thinking of buying it.')}</p><button type="button" className="outline" ref={changeControl} onClick={write}>{t(...WORDS.write)}</button></>}
      {state === 'given' && review && (
        <div className="sd-said" ref={sentPlace} tabIndex={-1} role="group" aria-label={t(...WORDS.yours)}>
          {justSent && <p role="status"><strong>{t(...WORDS.thanks)}</strong></p>}
          <Said review={review}><button type="button" className="outline" ref={changeControl} onClick={write}>{t(...WORDS.edit)}</button></Said>
        </div>
      )}
      {form && <Form of={form} />}
    </div>
  );
}

function Form({ of }: { of: NonNullable<ReturnType<typeof useProductReview>['form']> }) {
  const { t } = useLang();
  const { send, busy, sendLabel, changing, choice, firstControl, unrated, field, problem, cancel } = useProductReviewForm(of);
  const { value, label, name, optional, most, onChange, readOnly, autoComplete, placeholder } = field;
  return (
    <form className="sd-form" onSubmit={send} noValidate>
      <StarChoice choice={choice} first={firstControl} wrong={unrated} />
      <Words {...{ value, label, name, optional, most, onChange, readOnly, autoComplete }} hint={placeholder} rows={5} />
      <p className="sd-note">{t('يظهر تقييمك للجميع بعد أن نراجعه، مع اسمك الأول وأول حرف من اسم عائلتك.', 'Everybody sees your review after we check it, with your first name and the first letter of your last name.')}{changing && ` ${t('التعديل يُراجع من جديد.', 'A change is checked again.')}`}</p>
      {problem && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {problem}</p>}
      <div className="sd-do"><button className="solid" aria-disabled={busy || undefined}>{sendLabel}</button><button type="button" className="outline" onClick={cancel} aria-disabled={busy || undefined}>{t(...WORDS.cancel)}</button></div>
    </form>
  );
}
