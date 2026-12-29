import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { prepareMessage } from '../contact/prepared';
import { STORE_CONTACT } from '../lib/contact';
import { wayIn } from '../lib/places';
import { useSession } from '../lib/session';
import { whatsappFor } from '../parts/Help';
import { chooseRow, type Prepared } from './chat';
import { Orders } from './Orders';
import type { Words } from './words';

/** For an answer that needs to know the customer. Signing in leads back to the page they are on, with the conversation open and as it was. */
export function SignIn({ words, className = '' }: { words: Words; className?: string }) {
  return <Link className={`solid as-login ${className}`} to="/login" state={{ ...wayIn(useLocation()), chat: true }}>{words.signIn}</Link>;
}

/** The message that the assistant wrote for the store's team, and the order it is about. The customer reads it in the form of the contact page and sends it there; here nothing is sent. */
export function Letter({ id, letter, words }: { id: string; letter: Prepared; words: Words }) {
  const go = useNavigate(), isGuest = useSession().state === 'guest';
  const { choice, selected } = letter;
  const choosing = choice && selected === undefined;
  const row = selected != null ? choice?.rows[selected] : undefined;
  const card = useRef<HTMLDivElement>(null), focus = useRef<number | null | undefined>(undefined);
  const select = (index: number | null | undefined) => {
    focus.current = index === undefined ? selected : null;
    chooseRow(id, index);
  };
  // Follow the control that replaced the one pressed, without stealing focus on reload or a change in another tab.
  useLayoutEffect(() => {
    if (focus.current === undefined || !card.current) return;
    const target = focus.current === null ? card.current.querySelector<HTMLButtonElement>('.as-letter button.link')
      : card.current.querySelectorAll<HTMLButtonElement>('button.as-order')[focus.current];
    target?.focus();
    focus.current = undefined;
  }, [selected]);
  const review = () => {
    const ready = row ? { ...letter, order: row.order_id, subject: row.subject } : letter;
    void go(prepareMessage(ready), { state: { prepared: Date.now() } });
  };
  return (
    <div ref={card} className="as-products">
      {choosing ? <Orders entries={choice.rows} choose={select} />
        : row ? <Orders entries={[row]} />
          : letter.order && <Orders entries={[{ order_id: letter.order, line_id: letter.line }]} />}
      <div className={choosing ? 'as-letter as-choosing' : 'as-letter'}>
        {choosing ? <button type="button" className="link" onClick={() => select(null)}>{words.none}</button> : <>
          {choice ? <header><h3>{words.letter}</h3><button type="button" className="link" onClick={() => select(undefined)}>{words.back}</button></header> : <h3>{words.letter}</h3>}
          <p dir="auto">{letter.message}</p>
          {isGuest ? <SignIn words={words} /> : <button type="button" className="solid" onClick={review}>{words.review}</button>}
        </>}
        <div>
          <a className="link" href={STORE_CONTACT.phone.href}>{words.call}</a>
          <a className="link" href={whatsappFor(letter.message)} target="_blank" rel="noreferrer">{words.whatsapp}</a>
        </div>
      </div>
    </div>
  );
}
