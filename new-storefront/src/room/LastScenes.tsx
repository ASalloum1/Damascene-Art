import { Failed, Waiting } from '../parts/States';
import type { SceneMaking } from './useScene';
import type { SceneWords } from './words';

type Props = { scenes: Pick<SceneMaking, 'last' | 'scene' | 'show'>; words: SceneWords };
/** The scenes this customer made before, to look at again. A failed answer leaves the ones that are here. */
export function LastScenes({ scenes: { last, scene, show }, words }: Props) {
  return (
    <section className="room-last" aria-label={words.last}>
      <h2>{words.last}</h2>
      {last.all.length ? (
        <ul>
          {last.all.map((one) => (
            <li key={one.id}>
              <button type="button" onClick={() => show(one)} aria-pressed={one.id === scene?.id} aria-label={words.showAgain(one.prompt)}>
                <img src={one.address} alt="" loading="lazy" />
                <span><span dir="auto">{one.prompt}</span>{one.id === scene?.id && <b className="badge" data-tone="strong">{words.shownNow}</b>}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : last.state === 'ready' ? <p>{words.lastNone}</p> : last.state === 'failed' ? <Failed onRetry={last.retry}>{last.problem}</Failed> : <Waiting rows={1} />}
    </section>
  );
}
