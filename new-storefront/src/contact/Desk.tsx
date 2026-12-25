import { Wifi, WifiOff } from 'lucide-react';
import { useLang } from '../lib/lang';
import type { User } from '../lib/session';
import { PageHead, Waiting } from '../parts/States';
import { Conversations } from './Conversations';
import { ListenToAll } from './Listen';
import { NewMessage } from './NewMessage';
import { Ways } from './Parts';
import { Thread } from './Thread';
import { useSupport } from './useContact';
import { CONTACT_COPY } from './words/contact';

/** The customer's conversations beside the open one, or beside a new message. */
export function Desk({ user }: { user: User }) {
  const { lang } = useLang();
  const support = useSupport(user), { showing, open, writing, live, close, place } = support;
  const words = CONTACT_COPY[lang];
  // A phone shows the list first, unless it is empty or something was opened.
  return (
    <>
      <PageHead title={words.title} side={live && <p className="ct-live" role="status">{live.on ? <Wifi aria-hidden /> : <WifiOff aria-hidden />} {live.text}</p>}>{words.lead}</PageHead>
      <ListenToAll {...support.listening} />
      <div className="ct-desk" data-phone={showing === 'conversation' || showing === 'new' ? 'main' : 'list'}>
        <div className="ct-side"><Conversations support={support} /></div>
        <div className="ct-main">
          {open ? <Thread key={open.conversation.id} open={open} onBack={close} heading={place('conversation')} />
            : showing === 'loading' ? <Waiting />
            : showing === 'unknown' ? <p role="alert">{words.unknown}</p>
            : <NewMessage key={writing.origin} writing={writing} onBack={close} heading={place('new')} />}
        </div>
        <Ways className="ct-ways-desk" />
      </div>
    </>
  );
}
