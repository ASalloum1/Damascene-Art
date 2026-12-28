import { Image } from 'lucide-react';
import { useId, useRef, useState, type CSSProperties } from 'react';
import { useLang } from '../lib/lang';
import { Clock } from '../parts/Clock';
import { Relief } from '../parts/Relief';
import type { PictureAsking } from '../requests/useOrderPicture';
import { REQUEST_COPY } from '../requests/words/request';
import { PICTURE } from '../picture/words';
import { SCENE } from '../room/words';

/** Under the field with the wish: the button that has a picture made of it. On a laptop the picture stands beside the form (Beside.tsx), on a phone here. */
export function WishPicture({ picture: { ask, since, made, photo, blocked, left, replaces, trouble }, name }: { picture: PictureAsking; name: string }) {
  const { lang } = useLang(), words = REQUEST_COPY[lang], note = useId(), row = useRef<HTMLDivElement>(null), making = since !== null;
  const says = blocked ?? [made ? words.pictureChange : words.pictureHow, replaces && words.pictureInstead, made && left].filter(Boolean).join(' ');
  const press = () => { if (ask()) row.current?.focus({ preventScroll: true }); }; // the pressed button goes away
  return (
    <div className="wr-picture">
      <div ref={row} className="wr-ask" tabIndex={-1}>
        {!making && <button type="button" className="outline" onClick={press} aria-disabled={blocked ? true : undefined} aria-describedby={note}><Image aria-hidden /> {made ? words.pictureAgain : words.pictureShow}</button>}
        <p id={note} role="status">{making ? <><strong>{SCENE[lang].making} <Clock since={since} /></strong> {words.pictureMeanwhile}</> : says}</p>
      </div>
      {trouble && <p className="field-error" role="alert">{trouble}</p>}
      {making ? <Relief className="relief-coming wr-here" src={photo} ratio={1} eager /> : made && <Drawn key={made.id} className="wr-here" address={made.address} name={name} />}
    </div>
  );
}

/** The picture, with what it is. It fills its place when that cuts only a little off, because a name can stand near an edge; otherwise all of it is shown. */
export function Drawn({ address, name, className }: { address: string; name: string; className: string }) {
  const { lang } = useLang(), [shape, setShape] = useState<number | 'gone' | null>(null);
  if (shape === 'gone') return null;
  return (
    <figure className={`${className} ground`} data-here={shape ? true : undefined} style={{ '--shape': shape ?? 1 } as CSSProperties}>
      <div className={shape ? 'takes-colour' : undefined}>
        <img src={address} alt={`${PICTURE[lang].card}: ${name}`} onLoad={({ currentTarget }) => setShape(currentTarget.naturalWidth / currentTarget.naturalHeight)} onError={() => setShape('gone')} />
        <figcaption>{REQUEST_COPY[lang].pictureTrue}</figcaption>
      </div>
    </figure>
  );
}
