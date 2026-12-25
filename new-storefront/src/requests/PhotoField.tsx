import { CircleAlert, ImagePlus, X } from 'lucide-react';
import { useCallback, useId, useRef, type ReactNode } from 'react';
import { PHOTO_TYPES } from './lines';

/** A photo that is still on the customer's device. */
export function LocalPhoto({ file, alt = '' }: { file: File; alt?: string }) {
  const show = useCallback((image: HTMLImageElement | null) => {
    if (!image) return;
    const address = URL.createObjectURL(file);
    image.hidden = false;
    image.src = address;
    return () => URL.revokeObjectURL(address);
  }, [file]);
  // Not every file with the name of a photo is one: without a picture, its name is enough.
  return <img ref={show} alt={alt} onError={(event) => { event.currentTarget.hidden = true; }} />;
}

type Props = {
  /** What the control is called, what it says while it is empty and once a file is chosen. */
  label: string; ask: ReactNode; chosen: ReactNode; hint?: ReactNode; note?: ReactNode; remove: string;
  file: File | null; onChange: (file: File | null) => void; error?: ReactNode; id?: string; disabled?: boolean;
};
/** One photo to send: the whole box is the control, and shows the photo that was chosen. */
export function PhotoField({ label, ask, chosen, hint, note, remove, file, onChange, error, id, disabled }: Props) {
  const own = useId(), name = id ?? own;
  const input = useRef<HTMLInputElement>(null);
  const clear = () => { if (input.current) { input.current.value = ''; input.current.focus(); } onChange(null); };
  return (
    <div className="field rq-photo">
      {note && file && <p className="field-hint">{note}</p>}
      <label className="rq-photo-box" data-chosen={file ? true : undefined}>
        <input ref={input} id={name} className="sr" type="file" accept={PHOTO_TYPES.join(',')} aria-label={label} aria-invalid={error ? true : undefined} aria-describedby={[hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(' ') || undefined}
          disabled={disabled} onChange={(event) => onChange(event.target.files?.[0] ?? null)} />
        {file ? <LocalPhoto file={file} /> : <ImagePlus aria-hidden />}
        <span className="rq-photo-words"><strong>{file ? chosen : ask}</strong>{hint && <span id={`${name}-hint`}>{hint}</span>}</span>
      </label>
      {error && <p className="field-error" id={`${name}-error`} role="alert"><CircleAlert aria-hidden /> {error}</p>}
      {file && <button type="button" className="link rq-photo-off" onClick={clear} disabled={disabled}><X aria-hidden /> {remove}</button>}
    </div>
  );
}
