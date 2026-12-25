import { ImageUp, X } from 'lucide-react';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { nameOf, useLang } from '../lib/lang';
import { Photo } from './Photo';
import { PHOTO_TYPES, type Source } from './scenes';
import type { SceneWords } from './words';

type Props = { source: Source | null; onChange: (source: Source | null) => void; busy: boolean; words: SceneWords; children: ReactNode };
/** The box is the control: a press or a photo dropped on it chooses the photo, and chooses another one later. */
export function PhotoBox({ source, onChange, busy, words, children }: Props) {
  const { lang } = useLang();
  const input = useRef<HTMLInputElement>(null), box = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState(false);
  const take = (file: File | undefined) => { if (file) onChange({ file }); };
  const drop = {
    onDragOver: (event: DragEvent) => { if (busy) return; event.preventDefault(); setOver(true); },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
    onDrop: (event: DragEvent) => { event.preventDefault(); setOver(false); if (!busy) take(event.dataTransfer.files[0]); },
  };
  return (
    <div className="room-photo" role="group" aria-label={words.sourceGroup} {...drop}>
      <input ref={input} type="file" accept={PHOTO_TYPES} hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; take(file); }} />
      <div className="room-drop" data-over={over || undefined} data-chosen={source ? true : undefined}>
        <button ref={box} type="button" onClick={() => input.current?.click()} disabled={busy} aria-label={source ? words.replacePhoto : undefined} title={source ? words.replacePhoto : undefined}>
          {source && !over ? <Photo source={source} alt={words.chosenImageAlt} /> : <><ImageUp aria-hidden /><strong>{over ? words.dropHere : words.dropTitle}</strong><span>{words.dropHint}</span></>}
        </button>
        {source && !over && <p><bdi>{'piece' in source ? nameOf(source.piece, lang) : source.file.name}</bdi></p>}
        {source && <button type="button" className="round" onClick={() => { onChange(null); box.current?.focus(); }} disabled={busy} aria-label={words.removeImage} title={words.removeImage}><X aria-hidden /></button>}
      </div>
      {children}
    </div>
  );
}
