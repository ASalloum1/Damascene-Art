import { LoaderCircle, Sparkles } from 'lucide-react';
import { MOST } from './scenes';
import type { SceneWords } from './words';

type Props = { value: string; onChange: (value: string) => void; onGenerate: () => void; busy: boolean; wait: number; ready: boolean; words: SceneWords };
/** The place in the customer's words, with the button that makes the scene inside the field, as in the assistant. */
export function Description({ value, onChange, onGenerate, busy, wait, ready, words }: Props) {
  const status = busy ? words.generating : wait ? words.wait(wait) : value ? null : words.promptEmpty;
  return (
    <div className="room-write">
      <label htmlFor="scene-prompt">{words.promptLabel}</label>
      <div className="room-field" data-over={value.length > MOST || undefined}>
        {/* A little more than the limit fits, so a pasted text is shown whole and marked instead of cut. */}
        <textarea id="scene-prompt" rows={1} dir={value ? 'auto' : undefined} value={value} onChange={(event) => onChange(event.target.value)} maxLength={MOST + 100} placeholder={words.promptPlaceholder} disabled={busy}
          aria-invalid={value.length > MOST || undefined} aria-describedby="scene-status" />
        <button type="button" className="round" onClick={onGenerate} disabled={!ready} data-wait={(!busy && wait > 0) || undefined} aria-label={words.generate} title={words.generate} aria-busy={busy || undefined} aria-describedby="scene-status">
          {busy ? <LoaderCircle className="room-turn" aria-hidden /> : wait ? <span aria-hidden="true">{wait}</span> : <Sparkles aria-hidden />}
        </button>
      </div>
      <div className="room-under"><span id="scene-status" aria-live="polite">{status}</span>{value && <bdi dir="ltr" data-over={value.length > MOST || undefined}>{value.length} / {MOST}</bdi>}</div>
    </div>
  );
}
