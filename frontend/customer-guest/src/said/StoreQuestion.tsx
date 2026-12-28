import { CircleAlert, Star } from 'lucide-react';
import { useEffect, useRef, type MouseEvent } from 'react';
import { useBottomPlace, useOwnKeys, useStoreAnswer, useStoreRatingForm, useTagWords, useWaitsForScene, type StoreQuestion as Question } from '../account/useStoreQuestion';
import { Dialog } from '../parts/Dialog';
import { Field } from '../parts/Field';
import '../styles/said.css';
import '../styles/store-tag.css';
import { Five, StarChoice } from './Five';

/** A paper tag at the edge of the page, or a window when the customer opened it. */
export const StoreQuestion = ({ question }: { question: Question }) => (question.opened ? <AskedWindow question={question} /> : <Tag question={question} />);

function AskedWindow({ question }: { question: Question }) {
  const { box, name, text, close, ...answer } = useStoreAnswer(question);
  return <Dialog title={text} onClose={close}><section ref={box} tabIndex={-1} aria-label={name} className="sd-ask easy"><Rest question={question} answer={answer} close={close} /></section></Dialog>;
}

type Answer = Pick<ReturnType<typeof useStoreAnswer>, 'state' | 'rating' | 'closeControl' | 'closeLabel' | 'sendGone'>;
function Rest({ question, answer: { state, rating, closeControl, closeLabel, sendGone }, close }: { question: Question; answer: Answer; close: () => void }) {
  if (state === 'asking') return <Form question={question} sendGone={sendGone} close={close} closeControl={closeControl} closeLabel={closeLabel} />;
  return <>{rating && <p className="sd-facts"><Five stars={rating.stars} /><span>{rating.starsText}</span><strong>{rating.text}</strong></p>}<div className="sd-do"><button type="button" className="outline" ref={closeControl} onClick={close}>{closeLabel}</button></div></>;
}

function Form({ question, sendGone, close, closeControl, closeLabel }: { question: Question; close: () => void } & Pick<Answer, 'sendGone' | 'closeControl' | 'closeLabel'>) {
  const { scope, choice, note, send, canSend, busy, sendLabel, problem } = useStoreRatingForm(question, sendGone);
  const { placeholder, ...field } = note ?? {};
  return (
    <form className="sd-form" onSubmit={send} noValidate>
      <p>{scope}</p>
      <StarChoice choice={choice} />
      {note && <Field {...field} label={note.label} hint={placeholder} />}
      {problem && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {problem}</p>}
      <div className="sd-do">{canSend && <button className="solid" aria-disabled={busy || undefined}>{sendLabel}</button>}<button type="button" className="outline" ref={closeControl} onClick={close}>{closeLabel}</button></div>
    </form>
  );
}

function Tag({ question }: { question: Question }) {
  const { box, name, state, text, close, closeControl, closeLabel, sendGone } = useStoreAnswer(question);
  const { question: asks, order } = useTagWords(question.order);
  const { waits, watchFocus } = useWaitsForScene(question), hidden = question.hidden || waits;
  const { leave, around } = useOwnKeys(box, close, hidden);
  useBottomPlace(box);
  const thanks = state === 'thanks';
  return (
    <aside ref={box} aria-label={name} inert={hidden} data-at-once={question.talking || waits || undefined} className="st-tag" {...around} {...watchFocus}>
      <svg className="st-thread" viewBox="0 0 60 60" aria-hidden="true"><path d="M39 52C44 40 52 34 57 18S50 -2 60 -14" /><path d="M39 52C48 46 58 40 61 26S58 6 66 -8" /></svg>
      <i className="st-hole" aria-hidden="true" />
      <div className="st-paper">
        <h2 role={thanks ? 'status' : undefined} data-long={thanks || undefined}>{thanks ? text : asks}</h2>
        {!thanks && <TagForm question={question} sendGone={sendGone} />}
        <p className="st-foot">
          <span title={order.whole}>{order.word} <bdi dir="ltr" aria-hidden="true">{order.short}</bdi><bdi dir="ltr" className="sr">{order.whole}</bdi></span>
          <button type="button" ref={closeControl} onClick={leave}>{closeLabel}</button>
        </p>
      </div>
    </aside>
  );
}

/** The stars, and the rest once one is chosen: the tag opens upwards, so what was under the finger is then the button that sends. */
function TagForm({ question, sendGone }: { question: Question } & Pick<Answer, 'sendGone'>) {
  const { choice, note, send, canSend, busy, sendLabel, problem } = useStoreRatingForm(question, sendGone);
  const words = useTagWords(question.order);
  const open = note !== null, openedAt = useRef(0);
  useEffect(() => { if (open) openedAt.current = performance.now(); }, [open]);
  // A rating cannot be changed once it is sent, so a second tap on a star does not send it.
  const press = (event: MouseEvent) => { if (event.detail > 0 && event.timeStamp - openedAt.current < 800) event.preventDefault(); };
  return (
    <form onSubmit={send} noValidate>
      <TagStars choice={choice} />
      {note && (
        <div className="st-more">
          <p>{words.scope}</p>
          <Field {...note} label={words.note} optional={false} placeholder={words.note} />
          {problem && <p className="st-problem" role="alert"><CircleAlert aria-hidden /> <span>{problem}</span></p>}
          {canSend && <button className="solid" aria-disabled={busy || undefined} onClick={press}>{sendLabel}</button>}
        </div>
      )}
    </form>
  );
}

function TagStars({ choice }: { choice: ReturnType<typeof useStoreRatingForm>['choice'] }) {
  const { group, onKeyDown, label, row, stars } = choice;
  return (
    <fieldset ref={group} className="st-stars" onKeyDown={onKeyDown}>
      <legend className="sr">{label}</legend>
      <div {...row}>{stars.map(({ stars: n, lit, text, label: under, input }) => <label key={n} data-lit={lit || undefined} {...under}><input className="sr" {...input} /><Star aria-hidden /><span className="sr">{text}</span></label>)}</div>
    </fieldset>
  );
}
