import { Link, useLocation } from 'react-router';
import { openAssistant } from '../assistant/open';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import { PageHead, Waiting } from '../parts/States';
import '../styles/requests.css'; // the photo field
import '../styles/contact.css';
import { Desk } from './Desk';
import { Ways } from './Parts';
import { CONTACT_COPY } from './words/contact';

const numberIn = (query: URLSearchParams, name: string) => { const value = query.get(name) ?? ''; return /^[1-9]\d*$/.test(value) ? Number(value) : null; };

/** The conversations with the Support Team. `?product=42` asks about a product, with its photo; `?request=49` is about a custom order. */
export function Contact() {
  const { lang } = useLang();
  const { user, state } = useSession();
  const { pathname, search } = useLocation();
  const query = new URLSearchParams(search), product = numberIn(query, 'product'), request = numberIn(query, 'request');
  const words = CONTACT_COPY[lang];
  useTitle(words.title);
  return (
    <div className="page ct">
      {user ? <Desk key={`${user.id}:${product}:${request}`} user={user} product={product} request={request} /> : (
        <>
          <PageHead title={words.title}>{words.lead}</PageHead>
          {state === 'asking' ? <Waiting /> : (
            <div className="ct-guest">
              <section aria-labelledby="ct-guest">
                <h2 id="ct-guest">{words.visitorTitle}</h2>
                <p>{words.visitorBody}</p>
                <div className="ct-do"><Link className="solid" to="/login" state={{ from: `${pathname}${search}` }}>{words.signIn}</Link><Link className="outline" to="/register" state={{ from: `${pathname}${search}` }}>{words.register}</Link></div>
              </section>
              <div className="ct-aside">
                <section aria-labelledby="ct-assistant"><h2 id="ct-assistant">{words.assistantTitle}</h2><p>{words.assistantBody}</p><button type="button" className="outline" onClick={() => openAssistant()}>{words.askAssistant}</button></section>
                <Ways />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
