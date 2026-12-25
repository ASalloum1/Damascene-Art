import { ImagePlus } from 'lucide-react';
import { useId, useRef } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { usePageSurface, useSurface } from '../lib/surface';
import { Words } from '../parts/Field';
import { Help } from '../parts/Help';
import { Relief } from '../parts/Relief';
import { useScene } from '../room/useScene';
import { SCENE } from '../room/words';
import { useAddress } from '../wish/Photo';
import '../styles/in-room.css';
import { Answer, Last } from './Answer';
import { Choose } from './Choose';
import { Question } from './Question';

const PLACES: [ar: string, en: string][] = [
  ['على طاولة السفرة قرب النافذة', 'on the dining table by the window'],
  ['على رفّ خشب في غرفة الجلوس', 'on a wooden shelf in the living room'],
  ['في مدخل البيت على طاولة صغيرة', 'on a small table in the hallway'],
];

/** A product in the customer's own place: a question that fills itself, and a picture that answers it. */
export function InRoom() {
  const { t, lang } = useLang(), words = SCENE[lang], id = useId();
  const { chooser, field, place, ...making } = useScene();
  const { source, busy, problems, description } = making;
  const piece = source && 'piece' in source ? source.piece : null, own = useAddress(source && 'file' in source ? source.file : null);
  const picture = piece ? piece.images[0] : own, device = useRef<HTMLInputElement>(null);
  usePageSurface(useSurface(piece?.images[0]));
  const suggestions = PLACES.map((one) => one[lang === 'ar' ? 0 : 1]), suggested = !description.trim() || suggestions.includes(description);
  return (
    <div className="easy">
      <div className="rm">
        <Question name={!source ? null : piece ? making.sourceName : t('المنتج الذي في صورتك', 'the product in your photo')} place={description} />
        <div className="rm-make">
          <section className="rm-from" aria-label={words.photoChosen} data-full={source ? true : undefined} data-over={making.over || undefined} {...making.drop}>
            {source && <Relief src={picture} shown={1} words={making.sourceName} ratio={0.8} small eager />}
            {/* One place for the buttons with a product and without one: the focus stays on them. */}
            <div className="rm-from-words">
              {source ? (
                <div>
                  <p><strong><bdi>{making.sourceName}</bdi></strong></p>
                  <p className="rm-from-links">{piece && <Link className="link" to={`/products/${piece.id}`}>{t('افتح صفحة المنتج', 'Open the product')}</Link>}<button type="button" className="link" aria-disabled={busy} onClick={making.removeSource}>{piece ? t('أزل المنتج', 'Remove the product') : words.photoRemove}</button></p>
                </div>
              ) : <p className="rm-lead">{t('اختر منتجاً، واكتب أين تريد أن تراه. نصنع لك صورة له في ذلك المكان.', 'Choose a product and write where you want to see it. We make you a picture of it in that place.')}</p>}
              <div className="rm-ways">
                <button type="button" ref={chooser} className={source ? 'outline' : 'solid'} aria-disabled={busy} onClick={making.choose} aria-describedby={problems.photo ? `${id}-photo` : undefined}>{piece ? t('اختر منتجاً آخر', 'Choose another product') : words.fromShop}</button>
                <button type="button" className="outline" aria-disabled={busy} onClick={() => { if (!busy) device.current?.click(); }}><ImagePlus aria-hidden /> {source && !piece ? words.photoChange : words.photo}</button>
              </div>
              {!source && <p className="field-hint">{words.photoRule}</p>}
            </div>
            {problems.photo && <p className="field-error" id={`${id}-photo`} role="alert">{problems.photo}</p>}
            <input ref={device} className="sr" tabIndex={-1} aria-hidden="true" {...making.fileInput} />
          </section>
          <section className="rm-where" aria-label={words.description}>
            <Words ref={field} label={words.description} rows={3} value={description} readOnly={busy} maxLength={making.atMost} error={problems.description}
              hint={making.used > making.most - 100 ? <bdi dir="ltr">{making.used} / {making.most}</bdi> : t('اكتب كما تتكلم. كلما وصفت المكان أكثر، اقتربت الصورة منه.', 'Write as you speak. The more you say about the place, the closer the picture comes.')}
              onChange={(event) => making.describe(event.target.value)} />
            {suggested && <div className="rm-places"><p id={`${id}-places`}>{t('أو ابدأ من مكان جاهز:', 'Or start from one of these:')}</p><ul aria-labelledby={`${id}-places`}>{suggestions.map((one) => <li key={one}><button type="button" className="quiet" aria-pressed={one === description} onClick={() => making.describe(one)}>{one}</button></li>)}</ul></div>}
            <div className="rm-go">
              <button type="button" className={source ? 'solid' : 'outline'} aria-disabled={busy || making.wait > 0} onClick={making.make}>{busy ? words.making : words.make}</button>
              <p>{making.wait > 0 ? words.wait(making.wait) : words.howLong}</p>
            </div>
            {making.failure && <p className="field-error" role="alert">{making.failure}</p>}
          </section>
        </div>
        <Answer making={making} place={place} picture={picture ?? null} again={() => { field.current?.focus(); }} />
        <Last making={making} />
      </div>
      {making.choosing && <Choose chosen={piece?.id ?? null} {...making.choosing} />}
      <Help />
    </div>
  );
}
