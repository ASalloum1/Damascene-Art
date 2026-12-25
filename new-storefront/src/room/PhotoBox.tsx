import { ImageUp, X } from 'lucide-react';
import { useRef, type ReactNode, type RefObject } from 'react';
import { Photo } from './Photo';
import type { SceneMaking } from './useScene';
import type { SceneWords } from './words';

type Props = { scenes: Pick<SceneMaking, 'source' | 'sourceName' | 'fileInput' | 'drop' | 'over' | 'removeSource' | 'busy'>; chooser: RefObject<HTMLButtonElement | null>; words: SceneWords; children: ReactNode };
/** The box is the control: a press or a photo dropped on it chooses the photo, and chooses another one later. */
export function PhotoBox({ scenes: { source, sourceName, fileInput, drop, over, removeSource, busy }, chooser, words, children }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="room-photo" role="group" aria-label={words.photo} {...drop}>
      <input ref={input} {...fileInput} hidden />
      <div className="room-drop" data-over={over || undefined} data-chosen={source ? true : undefined}>
        <button ref={chooser} type="button" onClick={() => input.current?.click()} disabled={busy} aria-label={source ? words.photoChange : undefined} title={source ? words.photoChange : undefined}>
          {source && !over ? <Photo source={source} alt={words.photoChosen} /> : <><ImageUp aria-hidden /><strong>{over ? words.photoDrop : words.photoAsk}</strong><span>{words.photoRule}</span></>}
        </button>
        {source && !over && <p><bdi>{sourceName}</bdi></p>}
        {source && <button type="button" className="round" onClick={removeSource} disabled={busy} aria-label={words.photoRemove} title={words.photoRemove}><X aria-hidden /></button>}
      </div>
      {children}
    </div>
  );
}
