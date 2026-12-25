import { LoaderCircle, Sparkles } from 'lucide-react';
import type { RefObject } from 'react';
import type { SceneMaking } from './useScene';
import type { SceneWords } from './words';

type Props = { scenes: Omit<SceneMaking, 'chooser' | 'field' | 'place'>; field: RefObject<HTMLTextAreaElement | null>; words: SceneWords };
/** The place in the customer's words, with the button that makes the scene inside the field, as in the assistant. */
export function Description({ scenes: { description, describe, used, most, atMost, busy, wait, make }, field, words }: Props) {
  const status = busy ? words.making : wait ? words.wait(wait) : used ? null : words.descriptionMissing, over = used > most || undefined;
  return (
    <div className="room-write">
      <label htmlFor="scene-prompt">{words.description}</label>
      <div className="room-field" data-over={over}>
        <textarea ref={field} id="scene-prompt" rows={1} dir={description ? 'auto' : undefined} value={description} onChange={(event) => describe(event.target.value)} maxLength={atMost} placeholder={words.descriptionExample} readOnly={busy}
          aria-invalid={over} aria-describedby="scene-status" />
        <button type="button" className="round" onClick={make} aria-disabled={busy || wait > 0 || undefined} data-wait={wait > 0 || undefined} aria-label={words.make} title={words.make} aria-busy={busy || undefined} aria-describedby="scene-status">
          {busy ? <LoaderCircle className="room-turn" aria-hidden /> : wait ? <span aria-hidden="true">{wait}</span> : <Sparkles aria-hidden />}
        </button>
      </div>
      <div className="room-under"><span id="scene-status">{status}</span>{description && <bdi dir="ltr" data-over={over}>{used} / {most}</bdi>}</div>
    </div>
  );
}
