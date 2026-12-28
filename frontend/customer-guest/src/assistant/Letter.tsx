import { Link, useLocation, useNavigate } from 'react-router';
import { prepareMessage } from '../contact/prepared';
import { STORE_CONTACT } from '../lib/contact';
import { wayIn } from '../lib/places';
import { useSession } from '../lib/session';
import { whatsappFor } from '../parts/Help';
import type { Prepared } from './chat';
import { Orders } from './Orders';
import type { Words } from './words';

/** For an answer that needs to know the customer. Signing in leads back to the page they are on, with the conversation open and as it was. */
export function SignIn({ words, className = '' }: { words: Words; className?: string }) {
  return <Link className={`solid ${className}`} to="/login" state={{ ...wayIn(useLocation()), chat: true }}>{words.signIn}</Link>;
}

/** The message that the assistant wrote for the store's team, and the order it is about. The customer reads it in the form of the contact page and sends it there; here nothing is sent. */
export function Letter({ letter, words, leave }: { letter: Prepared; words: Words; leave: () => void }) {
  const go = useNavigate(), isGuest = useSession().state === 'guest';
  const review = () => { const form = prepareMessage(letter); leave(); void go(form, { state: { prepared: Date.now() } }); };
  return (
    <div className="as-products">
      {letter.order && <Orders ids={[letter.order]} />}
      <div className="as-letter">
        <h3>{words.letter}</h3>
        <p dir="auto">{letter.message}</p>
        {isGuest ? <SignIn words={words} /> : <button type="button" className="solid" onClick={review}>{words.review}</button>}
        <div>
          <a className="link" href={STORE_CONTACT.phone.href}>{words.call}</a>
          <a className="link" href={whatsappFor(letter.message)} target="_blank" rel="noreferrer">{words.whatsapp}</a>
        </div>
      </div>
    </div>
  );
}
