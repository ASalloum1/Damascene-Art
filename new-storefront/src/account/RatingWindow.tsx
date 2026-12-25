import { CircleCheck, X } from 'lucide-react';
import { useId } from 'react';
import { Field } from '../parts/Field';
import { Stars } from '../parts/Stars';
import { ReviewState } from './ReviewState';
import { StarPick } from './StarPick';
import { useStoreAnswer, useStoreRatingForm, type StoreQuestion } from './useStoreQuestion';

/** The quick rating after a delivery: a small window in the corner of the page, which stays usable beside it. */
export function RatingWindow({ question }: { question: StoreQuestion }) {
  const { box, closeControl, state, name, text, rating, close, closeLabel, sent } = useStoreAnswer(question), { hidden } = question;
  return (
    <aside ref={box} className="rate" tabIndex={-1} inert={hidden} data-hidden={hidden || undefined} aria-label={name}>
      <button ref={closeControl} type="button" className="icon rate-close" onClick={close} aria-label={closeLabel}><X aria-hidden /></button>
      {state === 'thanks' ? <div className="rate-thanks" role="status"><CircleCheck aria-hidden /><p>{text}</p></div>
        : state === 'asking' ? <Form question={question} text={text} onLater={close} laterLabel={closeLabel} onSent={sent} />
        : (
          <>
            <p className="rate-question">{text}</p>
            {rating && <p className="own-state"><Stars value={rating.stars} /> <ReviewState status={rating.status} text={rating.text} /></p>}
            <button type="button" className="quiet" onClick={close}>{closeLabel}</button>
          </>
        )}
    </aside>
  );
}

function Form({ question, text, laterLabel, onLater, onSent }: { question: StoreQuestion; text: string; laterLabel: string; onLater: () => void; onSent: () => void }) {
  const id = useId(), { scope, choice, note, send, canSend, busy, sendLabel, problem } = useStoreRatingForm(question, onSent);
  return (
    <form onSubmit={send} aria-labelledby={id}>
      <p className="rate-question" id={id}>{text}</p>
      <p className="rate-scope">{scope}</p>
      <StarPick choice={choice} disabled={busy} />
      {note && <Field className="rate-note" {...note} />}
      {problem && <p className="trouble" role="alert">{problem}</p>}
      <div className="rate-do">
        {canSend && <button className="solid" disabled={busy}>{sendLabel}</button>}
        <button type="button" className="quiet" onClick={onLater} disabled={busy}>{laterLabel}</button>
      </div>
    </form>
  );
}
