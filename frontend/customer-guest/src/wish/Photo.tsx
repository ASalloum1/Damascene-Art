import { ImagePlus } from 'lucide-react';
import { useId, useRef, useState, type DragEvent } from 'react';
import { useAddress } from '../lib/file';
import { useLang } from '../lib/lang';
import { PHOTO_TYPES } from '../requests/lines';
import type { Ordering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';

/** A place in the wall for the customer's own picture. Once it is there, a small copy of it says which one. A picture that is still being made for them will stand here, so none can be chosen before it is. */
export function Photo({ order: { form, set, problem, busy, photoFrom, photoLost, attached, pictureComing } }: { order: Pick<Ordering, 'form' | 'set' | 'problem' | 'busy' | 'photoFrom' | 'photoLost' | 'attached' | 'pictureComing'> }) {
  const { t, lang } = useLang();
  const id = useId(), words = REQUEST_COPY[lang], { photo } = form, own = useAddress(photo), address = own ?? attached?.address, error = problem('photo'), closed = busy || pictureComing;
  const [over, setOver] = useState(false), field = useRef<HTMLInputElement>(null);
  const drop = (event: DragEvent) => { event.preventDefault(); setOver(false); const file = event.dataTransfer.files[0]; if (file && !closed) set('photo', file); };
  return (
    <div className="wr-photo" onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} data-over={over || undefined}>
      <p className="wr-photo-name">{words.photoLabel} <small>{t('(اختياري)', '(optional)')}</small></p>
      <p id={`${id}-hint`} className="field-hint">{pictureComing ? words.pictureComing : attached ? words.fromWish : photo ? photoFrom === 'room' ? words.fromScene : <bdi>{photo.name}</bdi> : <>{photoLost && <strong>{t('لم تبقَ صورتك بعد إعادة تحميل الصفحة، اخترها من جديد. ', 'Your picture did not stay after the page loaded again. Choose it again. ')}</strong>}{t('صورة لشيء يشبه ما تريده. ', 'A picture of something like what you want. ')}{words.uploadHint}</>}</p>
      <input ref={field} id={id} className="sr" type="file" accept={PHOTO_TYPES.join(',')} disabled={closed} onChange={(event) => { const file = event.target.files?.[0]; if (file) set('photo', file); event.target.value = ''; }} aria-invalid={error ? true : undefined} aria-describedby={[`${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')} />
      <label htmlFor={id} className="wr-niche spot" data-own={address ? true : undefined}>
        {address ? <><img src={address} alt="" width={112} height={140} /><u>{t('اختر صورة أخرى', 'Choose another picture')}</u></> : <>{t('أضف صورة', 'Add a picture')}<ImagePlus aria-hidden /></>}
      </label>
      {(photo || attached) && <button type="button" className="link" onClick={() => { field.current?.focus(); set('photo', null); }} disabled={closed}>{words.removePhoto}</button>}
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}
