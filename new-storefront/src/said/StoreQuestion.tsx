import { CircleAlert } from 'lucide-react';
import type { Ref } from 'react';
import { useStoreAnswer, useStoreRatingForm, type StoreQuestion as Question } from '../account/useStoreQuestion';
import { Dialog } from '../parts/Dialog';
import { Field } from '../parts/Field';
import '../styles/said.css';
import { Five, StarChoice } from './Five';

/** At the end of a page, or in a window when the customer opened it. */
export function StoreQuestion({ question }: { question: Question }) {
  const { box, name, text, close, ...answer } = useStoreAnswer(question);
  const rest = <Rest question={question} answer={answer} close={close} />;
  if (question.opened) return <Dialog title={text} onClose={close}><section ref={box} tabIndex={-1} aria-label={name} className="sd-ask easy">{rest}</section></Dialog>;
  return <aside ref={box} tabIndex={-1} aria-label={name} inert={question.hidden} className="sd-ask sd-asks easy"><h2 role={answer.state === 'thanks' ? 'status' : undefined}>{text}</h2>{rest}</aside>;
}

type Answer = Pick<ReturnType<typeof useStoreAnswer>, 'state' | 'rating' | 'closeControl' | 'closeLabel' | 'sent'>;
function Rest({ question, answer: { state, rating, closeControl, closeLabel, sent }, close }: { question: Question; answer: Answer; close: () => void }) {
  if (state === 'asking') return <Form question={question} sent={sent} close={close} closeLabel={closeLabel} />;
  return <>{rating && <p className="sd-facts"><Five stars={rating.stars} /><span>{rating.starsText}</span><strong>{rating.text}</strong></p>}<div className="sd-do"><button type="button" className="outline" ref={closeControl as Ref<HTMLButtonElement>} onClick={close}>{closeLabel}</button></div></>;
}

function Form({ question, sent, close, closeLabel }: { question: Question; sent: () => void; close: () => void; closeLabel: string }) {
  const { scope, choice, note, send, canSend, busy, sendLabel, problem } = useStoreRatingForm(question, sent);
  const { placeholder, ...field } = note ?? {};
  return (
    <form className="sd-form" onSubmit={send} noValidate>
      <p>{scope}</p>
      <StarChoice choice={choice} />
      {note && <Field {...field} label={note.label} hint={placeholder} />}
      {problem && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {problem}</p>}
      <div className="sd-do">{canSend && <button className="solid" aria-disabled={busy || undefined}>{sendLabel}</button>}<button type="button" className="outline" onClick={close}>{closeLabel}</button></div>
    </form>
  );
}
