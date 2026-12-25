import { ImagePlus } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { useLang } from '../lib/lang';
import { Relief } from '../parts/Relief';
import { PHOTO_TYPES } from '../requests/lines';
import type { Ordering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';

/** An address for a file while it is shown. */
export function useAddress(file: Blob | null) {
  const [made, setMade] = useState<{ file: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address must be made and given back with the file
    setMade({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return file && made?.file === file ? made.url : null;
}

/** A place in the wall for the customer's own picture: half of it is carved as soon as it is there. */
export function Photo({ order: { form, set, problem, busy, photoFromScene, photoLost } }: { order: Pick<Ordering, 'form' | 'set' | 'problem' | 'busy' | 'photoFromScene' | 'photoLost'> }) {
  const { t, lang } = useLang();
  const id = useId(), words = REQUEST_COPY[lang], { photo } = form, address = useAddress(photo), error = problem('photo');
  const [over, setOver] = useState(false), field = useRef<HTMLInputElement>(null);
  const drop = (event: DragEvent) => { event.preventDefault(); setOver(false); const file = event.dataTransfer.files[0]; if (file && !busy) set('photo', file); };
  return (
    <div className="wr-photo" onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} data-over={over || undefined}>
      <p className="wr-photo-name">{words.photoLabel} <small>{t('(اختياري)', '(optional)')}</small></p>
      <p id={`${id}-hint`} className="field-hint">{photo ? photoFromScene ? words.fromScene : <bdi>{photo.name}</bdi> : <>{photoLost && <strong>{t('لم تبقَ صورتك بعد إعادة تحميل الصفحة، اخترها من جديد. ', 'Your picture did not stay after the page loaded again. Choose it again. ')}</strong>}{t('صورة لشيء يشبه ما تريده. ', 'A picture of something like what you want. ')}{words.uploadHint}</>}</p>
      <input ref={field} id={id} className="sr" type="file" accept={PHOTO_TYPES.join(',')} disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) set('photo', file); event.target.value = ''; }} aria-invalid={error ? true : undefined} aria-describedby={[`${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')} />
      <label htmlFor={id} className="wr-niche" data-own={address ? true : undefined}>
        {address && <Relief src={address} shown={0.5} words={photo?.name} eager />}
        <span className={address ? 'wr-niche-name' : 'wr-niche-ask'}>{address ? <u>{t('اختر صورة أخرى', 'Choose another picture')}</u> : <>{t('أضف صورة', 'Add a picture')}<ImagePlus aria-hidden /></>}</span>
      </label>
      {photo && <button type="button" className="link" onClick={() => { field.current?.focus(); set('photo', null); }} disabled={busy}>{words.removePhoto}</button>}
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}
