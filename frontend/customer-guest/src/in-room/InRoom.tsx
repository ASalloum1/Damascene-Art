import { Camera, CircleAlert, ImagePlus, LayoutGrid } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { nameOf, useLang } from '../lib/lang';
import { useMedia } from '../lib/media';
import { calm } from '../lib/near';
import { hideBroken, photoProps } from '../lib/picture';
import { usePageSurface, useSurface } from '../lib/surface';
import { useAround } from '../parts/Field';
import { Help } from '../parts/Help';
import { useScene } from '../room/useScene';
import { SCENE } from '../room/words';
import { useAddress } from '../wish/Photo';
import '../styles/wish.css';
import '../styles/in-room.css';
import { Answer, Last } from './Answer';
import { Choose } from './Choose';
import { Question } from './Question';
import { Slot } from './Slot';

/** A product of the shop in the customer's own place: a question that fills itself, and a picture that answers it. */
export function InRoom() {
  const { lang } = useLang(), words = SCENE[lang], touch = useMedia('(pointer: coarse)');
  const { chooser, taker, field, answer, ...making } = useScene();
  const { piece, place, busy, problems, description, failure } = making;
  const room = useAddress(place), device = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  /** The shape of the photo of the place, which is the shape of the picture too. */
  const [shape, setShape] = useState(4 / 3);
  usePageSurface(useSurface(piece?.images[0]));
  const text = useAround({ label: words.description, optional: true, error: problems.description, hint: making.used > making.most - 100 ? <bdi dir="ltr">{making.used} / {making.most}</bdi> : words.descriptionHint });
  // It stands under the button, which can be the last thing on the screen.
  const failed = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (failure) failed.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }, [failure]);
  const open = (input: HTMLInputElement | null) => { if (!busy) input?.click(); };
  return (
    <div className="easy">
      <div className="rm">
        <Question name={piece && nameOf(piece, lang)} place={description} placed={place !== null} />
        <div className="rm-make">
          <Slot title={words.product} control={chooser} onPress={making.choose} off={busy || making.bringing} error={problems.product}
            picture={piece && (piece.images[0] ? <img key={piece.id} {...photoProps(piece.images[0], '(max-width: 900px) 50vw, 32vw', hideBroken)} alt="" /> : <span />)} name={piece ? nameOf(piece, lang) : undefined}
            ask={<><LayoutGrid aria-hidden />{making.bringing ? words.productsLoading : words.productAsk}</>} change={words.productChange} />
          <Slot title={words.place} control={taker} onPress={() => open(device.current)} off={busy} error={problems.place} data-over={making.over || undefined} {...making.drop}
            picture={place && (room ? <img src={room} alt={words.placeShown} onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setShape(naturalWidth / naturalHeight)} onError={making.placeBroken} /> : <span />)}
            ask={<><ImagePlus aria-hidden />{words.placeAsk}</>} change={words.placeChange}
            beside={<>
              {touch && <button type="button" className="link" aria-disabled={busy || undefined} onClick={() => open(camera.current)}><Camera aria-hidden /> {words.placeCamera}</button>}
              <input ref={device} hidden {...making.fileInput} /><input ref={camera} hidden capture="environment" {...making.fileInput} />
            </>}
            hint={place ? undefined : <>{making.placeLost && <strong>{words.placeLost} </strong>}{words.placeHint}</>} />
          <section className="rm-where" aria-label={words.description}>
            {text.title}
            {/* The sunk slab of the custom order (wish.css), where text is written on this site too. */}
            <textarea ref={field} className="wr-slab" {...text.aria} placeholder={words.descriptionExample} value={description} readOnly={busy} maxLength={making.atMost} dir={description ? 'auto' : undefined} onChange={(event) => making.describe(event.target.value)} />
            {text.notes}
            <div className="rm-go">
              <button type="button" className="solid" aria-disabled={busy || making.wait > 0 || making.full !== null || undefined} onClick={making.make}>{busy ? words.making : words.make}</button>
              {!making.full && <p>{making.wait > 0 ? words.wait(making.wait) : words.howLong}</p>}
              <p role="status">{making.full}</p>
            </div>
            {failure && <p ref={failed} className="field-error" role="alert"><CircleAlert aria-hidden /> {failure}</p>}
          </section>
        </div>
        <Answer making={making} place={answer} picture={room} shape={shape} again={() => { taker.current?.focus(); }} />
        <Last making={making} />
      </div>
      {making.choosing && <Choose chosen={piece?.id ?? null} {...making.choosing} />}
      <Help />
    </div>
  );
}
