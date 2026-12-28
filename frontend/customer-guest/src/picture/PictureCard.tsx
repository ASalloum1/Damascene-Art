import { Camera } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { shop, type Piece } from '../lib/api';
import { ApiError } from '../lib/answer';
import { useAddress } from '../lib/file';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { hideBroken, photoProps } from '../lib/picture';
import { useSession } from '../lib/session';
import { Clock } from '../parts/Clock';
import { Field, Words } from '../parts/Field';
import { Relief } from '../parts/Relief';
import { handOverWish } from '../requests/scene';
import { fullText, PHOTO_TYPES, photoProblem } from '../room/scenes';
import { SCENE } from '../room/words';
import '../styles/picture.css';
import { lastPlace, letGo, make, useAllowance, usePicture } from './making';
import { hasArabic, LONGEST_TEXT, LONGEST_WISH, plain, type Asked, type Craft, type Hand, type Made, type Picture } from './types';
import { leftToday, PICTURE, pictureError, written, writtenParts } from './words';

const HANDS: Hand[] = ['naskh', 'ruqaa', 'kufi'], CRAFTS: Craft[] = ['shell', 'laser'];

/** What the picture is asked for with. Where the customer had a choice and made none, it is the one that the card shows as chosen. Shell belongs to wood, so copper and brass have no choice of how it is written. */
function askedFor({ kind, text, hand, craft, wish }: Picture, shell: boolean): Asked {
  const words = plain(text), choice = kind === 'writing' && words !== '';
  return { text: words, hand: words && hasArabic(words) ? hand ?? (choice ? HANDS[0] : null) : null, craft: !words || (!shell && craft === 'shell') ? null : craft ?? (choice && shell ? CRAFTS[0] : null), wish: wish.trim() };
}

/** A product by its number: from the shop's own list, or asked for by itself when it is not there. Undefined until it is here, null when the shop has it no more. */
function usePiece(id: number | null) {
  const all = useLoad(id ? 'pieces' : null, shop.all), listed = all.data?.find((one) => one.id === id);
  const one = useLoad(id && !listed && (all.data || all.failed) ? `piece:${id}` : null, () => shop.piece(id!));
  const gone = one.error instanceof ApiError && [404, 422].includes(one.error.status);
  return { piece: listed ?? one.data ?? (gone ? null : undefined), retry: one.failed && !gone ? one.retry : null };
}

function Product({ piece }: { piece: Piece }) {
  const { lang } = useLang(), [first] = piece.images;
  return <><i>{first && <img {...photoProps(first, '76px', hideBroken)} alt="" width={76} height={84} />}</i><span>{nameOf(piece, lang)}</span>{piece.in_stock && <strong><Money amount={piece.price} /></strong>}</>;
}

/** One of the products that the customer may mean. `named`: words are to stand on it, so painted tile is none of them. */
function Candidate({ id, named, choose }: { id: number; named: boolean; choose: () => void }) {
  const { piece } = usePiece(id);
  return piece && !(named && piece.lettering === 'none') ? <li><button type="button" className="pc-product" onClick={choose}><Product piece={piece} /></button></li> : null;
}

/** One of a few answers. The arrow keys go from one to the next, as in every group of radio buttons. */
function OneOf<T extends string>({ title, all, chosen, choose, say, children }: { title: string; all: T[]; chosen: T; choose: (one: T) => void; say: Record<T, string>; children?: (one: T) => ReactNode }) {
  const group = useId();
  return (
    <fieldset className="pc-one">
      <legend>{title}</legend>
      <div>{all.map((one) => <label key={one}><input type="radio" className="sr" name={group} checked={one === chosen} onChange={() => choose(one)} aria-label={children && say[one]} />{children ? children(one) : <span>{say[one]}</span>}</label>)}</div>
    </fieldset>
  );
}

/**
 * A picture that the assistant offers: the questions that are still open, one button, and then the picture, all in one card.
 * It is a controlled card: `picture` belongs to whoever shows it, and `change` gets what the customer chose or typed, and
 * the finished picture. Nothing is made without a press. `id` names the card, so a picture that is still being made finds
 * it again on another page or after a reload. `among`: the products to choose from while `picture.product` is null.
 * `signIn` stands in the place of the button for a guest.
 */
export function PictureCard({ id, picture, change, among = [], signIn }: { id: string; picture: Picture; change: (fields: Partial<Picture>) => void; among?: number[]; signIn: ReactNode }) {
  const { lang } = useLang(), words = PICTURE[lang], go = useNavigate(), { state } = useSession(), by = `card:${id}`;
  const { kind, product } = picture, inRoom = kind === 'room', { piece, retry } = usePiece(product), name = piece ? nameOf(piece, lang) : '';
  const named = kind === 'writing' || (kind === 'change' && plain(picture.text) !== ''), shell = piece?.lettering === 'any';
  const { going, elsewhere, made: fresh, failed } = usePicture(by), made = fresh ?? picture.made ?? null;
  const { left, full } = useAllowance(state === 'in' && !going && (inRoom || !made));
  const [wrong, setWrong] = useState<string | null>(null), field = useId();
  const card = useRef<HTMLElement>(null), file = useRef<HTMLInputElement>(null);

  // The picture moves to whoever keeps this card. The conversation remembers it longer than this tab does.
  const keep = useEffectEvent((one: Made) => { change({ made: one }); letGo(by); });
  useEffect(() => { if (fresh) keep(fresh); }, [fresh]);

  /** What was pressed goes away with the answer. */
  const stay = () => card.current?.focus({ preventScroll: true });
  const set = (fields: Partial<Picture>) => { setWrong(null); if (failed) letGo(by); change(fields); };
  const ask = (place?: File) => {
    if (!product || (!inRoom && !piece)) return;
    const asked = askedFor(picture, shell), missing = place || asked.text ? null : kind === 'writing' ? words.nameMissing : asked.wish ? null : words.wishMissing;
    setWrong(missing);
    if (missing) { document.getElementById(field)?.focus(); return; }
    // What was only shown as chosen is chosen now, so the assistant knows it too.
    if (!place) change({ text: asked.text, hand: asked.hand, craft: asked.craft });
    void make(by, { product, asked, place });
    stay();
  };
  const choosePhoto = () => file.current?.click();
  const takePhoto = (chosen: File | undefined) => {
    const problem = chosen && photoProblem(chosen);
    setWrong(problem ? SCENE[lang][problem] : null);
    if (chosen && !problem) ask(chosen);
  };
  // The form may be open already, with this product: `wish` makes it a new one.
  const order = (one: Made, product: number) => { handOverWish({ ...one, product }); void go(`/custom-order?product=${product}`, { state: { wish: one.id } }); };

  const trouble = failed ? pictureError(failed, lang) : wrong, blocked = elsewhere ? words.elsewhere : full ? fullText(full, lang) : null, idle = state === 'in' && !blocked;
  const body = () => {
    if (going) return <Coming since={going.since} photo={piece?.images[0]} inRoom={going.inRoom} />;
    if (made) return (
      <>
        <Drawn made={made} name={name} inRoom={inRoom} />
        <div className="pc-in">
          {!inRoom && made.asked.text && <Written asked={made.asked} />}
          <p className="pc-note">{inRoom ? words.approximateRoom : words.approximate}</p>
          {trouble && <p className="pc-bad" role="alert">{trouble}</p>}
          {inRoom ? <div className="pc-ways"><Link className="link" to={`/products/${product}`}>{words.openProduct}</Link>{idle && <button type="button" className="link" onClick={choosePhoto}>{words.another}</button>}</div>
            : <button type="button" className="pc-do" onClick={() => order(made, product!)}>{words.order}</button>}
        </div>
      </>
    );
    if (product === null) return <><p className="pc-which">{words.which}</p><ul>{among.map((one) => <Candidate key={one} id={one} named={named} choose={() => { set({ product: one }); stay(); }} />)}</ul></>;
    if (piece === null) return <p className="pc-which">{words.productGone}</p>;
    if (retry) return <p className="pc-which" role="alert">{words.productFailed} <button type="button" className="link" onClick={retry}>{words.tryAgain}</button></p>;
    if (named && piece?.lettering === 'none') return <><Link className="pc-product" to={`/products/${piece.id}`}><Product piece={piece} /></Link><p className="pc-which">{words.noWordsOnTile}</p></>;
    const before = inRoom ? lastPlace() : null, asking = !picture.ready && !inRoom;
    return (
      <>
        {(asking || inRoom) && (piece ? <Link className="pc-product" to={`/products/${piece.id}`}><Product piece={piece} /></Link> : <span className="pc-product" aria-hidden="true"><i /></span>)}
        <div className="pc-in">
          {asking && <Questions picture={picture} shell={shell} set={set} field={field} wrong={wrong} />}
          {trouble && (failed || !asking) && <p className="pc-bad" role="alert">{trouble}</p>}
          {state === 'guest' ? signIn : (
            <>
              {inRoom && !before ? <button type="button" className="pc-do" disabled={!idle} onClick={choosePhoto}><Camera aria-hidden /> {words.addPlace}</button>
                : <button type="button" className="pc-do" disabled={!idle || (!inRoom && !piece)} onClick={() => ask(before ?? undefined)}>{words.show}</button>}
              {before && <button type="button" className="link pc-other" disabled={!idle} onClick={choosePhoto}>{words.changePlace}</button>}
              {(blocked || !asking) && <p className="pc-note">{blocked ?? (inRoom ? words.placeNote : [words.takes, left !== null && leftToday(left, lang)].filter(Boolean).join(' '))}</p>}
            </>
          )}
        </div>
      </>
    );
  };
  return (
    <section ref={card} className="pc" tabIndex={-1} aria-label={[inRoom ? SCENE[lang].scene : words.card, name].filter(Boolean).join(': ')}>
      <p className="sr" role="status">{going ? SCENE[lang].making : made ? SCENE[lang].ready : ''}</p>
      {inRoom && <input ref={file} type="file" accept={PHOTO_TYPES} hidden onChange={({ currentTarget }) => { takePhoto(currentTarget.files?.[0]); currentTarget.value = ''; }} />}
      {body()}
    </section>
  );
}

/** What the assistant does not know yet, filled in with what it knows. */
function Questions({ picture: { kind, text, hand, craft, wish }, shell, set, field, wrong }: { picture: Picture; shell: boolean; set: (fields: Partial<Picture>) => void; field: string; wrong: string | null }) {
  const { lang } = useLang(), words = PICTURE[lang], name = plain(text);
  if (kind === 'change') return name ? null : <Words id={field} label={words.wish} rows={2} maxLength={LONGEST_WISH} value={wish} onChange={({ target }) => set({ wish: target.value })} error={wrong} />;
  return (
    <>
      <Field id={field} label={words.name} value={text} maxLength={LONGEST_TEXT} autoComplete="off" onChange={({ target }) => set({ text: target.value })} error={wrong} />
      {(!name || hasArabic(name)) && <OneOf title={words.hand} all={HANDS} chosen={hand ?? HANDS[0]} choose={(one) => set({ hand: one })} say={words}>{(one) => <span className={`pc-${one}`} aria-hidden="true">{name || words.sample}</span>}</OneOf>}
      {shell && <OneOf title={words.craft} all={CRAFTS} chosen={craft ?? CRAFTS[0]} choose={(one) => set({ craft: one })} say={words} />}
    </>
  );
}

/** While the picture is made, its product is carved in the wall, or the customer's own place, and a light goes over it. */
function Coming({ since, photo, inRoom }: { since: number; photo?: string; inRoom: boolean }) {
  const { lang } = useLang(), words = SCENE[lang], place = useAddress(inRoom ? lastPlace() : null);
  return (
    <>
      <Relief className="relief-coming" src={place ?? photo} ratio={1} eager />
      <div className="pc-in"><p className="pc-news">{words.making} <Clock since={since} /></p><p className="pc-note">{words.mayLeave}</p></div>
    </>
  );
}

/** The name as text beside the picture, which may show it wrong. */
function Written({ asked }: { asked: Asked }) {
  const { lang } = useLang(), { name, manner } = writtenParts(asked, lang);
  return <p className="pc-written"><bdi>{name}</bdi>{manner && `${lang === 'ar' ? '، ' : ', '}${manner}`}</p>;
}

/** The whole picture: a part of it could be without the name. */
function Drawn({ made: { address, asked }, name, inRoom }: { made: Made; name: string; inRoom: boolean }) {
  const { lang } = useLang(), [gone, setGone] = useState<string | null>(null);
  if (gone === address) return <p className="pc-which">{PICTURE[lang].pictureGone}</p>;
  const says = [inRoom && SCENE[lang].scene, name, !inRoom && written(asked, lang)].filter(Boolean).join(lang === 'ar' ? '، ' : ', ');
  return <img key={address} className="pc-picture takes-colour" src={address} alt={says} onError={() => setGone(address)} />;
}
