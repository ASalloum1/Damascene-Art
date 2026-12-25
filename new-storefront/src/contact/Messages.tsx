import type { Ref } from 'react';
import { useLang } from '../lib/lang';
import { hideBroken } from '../lib/picture';
import { usePictures } from '../parts/Pictures';
import type { useConversation } from './useConversation';
import { CONTACT_COPY } from './words/contact';

/** The messages of a conversation, the newest at the end and in view. */
export function Messages({ box, days, photos, name }: { box: Ref<HTMLDivElement>; name: string } & Pick<ReturnType<typeof useConversation>, 'days' | 'photos'>) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang];
  const [viewer, open] = usePictures(photos, words.imageMessage);
  return (
    <>
      <div ref={box} className="ct-log" role="log" aria-label={name} tabIndex={0}>
        {days.map(({ day, messages }) => messages.map(({ id, by, who, text, at, photos: own }, index) => (
          <div key={id} className="ct-turn">
            {index === 0 && <p className="ct-day">{day}</p>}
            <div className="ct-message" data-own={by === 'customer' || undefined}>
              <p className="ct-from">{who} <time dateTime={at.iso}>{at.text}</time></p>
              <div className="ct-said">
                {text && <p dir="auto">{text}</p>}
                {own.map(({ index: photo, address }) => <button key={photo} type="button" className="ct-photo" onClick={() => open(photo)} aria-label={words.imageMessage}><img src={address} alt="" width={220} height={220} loading="lazy" onError={hideBroken} /></button>)}
              </div>
            </div>
          </div>
        )))}
      </div>
      {viewer}
    </>
  );
}
