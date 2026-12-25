import { useEffect, useRef } from 'react';
import { timeOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { hideBroken } from '../lib/picture';
import { usePictures } from '../parts/Pictures';
import { groupDay, readable, type Message } from './support';
import { CONTACT_COPY } from './words/contact';

/** The messages of a conversation, the newest at the end and in view. */
export function Messages({ messages, name }: { messages: Message[]; name: string }) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang], box = useRef<HTMLDivElement>(null);
  const photos = messages.flatMap(({ attachments }) => attachments.map(({ url }) => url));
  const [viewer, open] = usePictures(photos, words.imageMessage);
  const seen = useRef(false);
  useEffect(() => {
    const log = box.current, thread = log?.parentElement;
    if (!log || !thread) return;
    // On a phone the messages have no box of their own: the page itself goes to the reply under them.
    if (getComputedStyle(log).overflowY !== 'auto') thread.scrollIntoView({ block: 'end', behavior: 'instant' });
    else {
      log.scrollTop = log.scrollHeight;
      // Opened: the reply comes into view too. Later messages leave the page where it is.
      if (!seen.current) thread.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
    seen.current = true;
  }, [messages.length]);
  const days = messages.map(({ created_at: at }) => groupDay(at, lang));
  return (
    <>
      <div ref={box} className="ct-log" role="log" aria-label={name} tabIndex={0}>
        {messages.map(({ id, sender_role: sender, body, created_at: at, attachments }, index) => (
          <div key={id} className="ct-turn">
            {days[index] !== days[index - 1] && <p className="ct-day">{days[index]}</p>}
            <div className="ct-message" data-own={sender === 'customer' || undefined}>
              <p className="ct-from">{sender === 'customer' ? words.you : words.supportTeam} <time dateTime={at}>{timeOf(at, lang)}</time></p>
              <div className="ct-said">
                {body && <p dir="auto">{readable(body)}</p>}
                {attachments.map(({ id: photo, url }) => <button key={photo} type="button" className="ct-photo" onClick={() => open(photos.indexOf(url))} aria-label={words.imageMessage}><img src={url} alt="" width={220} height={220} loading="lazy" onError={hideBroken} /></button>)}
              </div>
            </div>
          </div>
        ))}
      </div>
      {viewer}
    </>
  );
}
