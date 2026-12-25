import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { Failed, Waiting } from '../parts/States';
import type { Scene } from './scenes';
import type { SceneWords } from './words';

type Props = { scenes: Scene[] | undefined; failed: boolean; error: unknown; onRetry: () => void; shown: number | undefined; onShow: (scene: Scene) => void; words: SceneWords };
/** The scenes this customer made before, to look at again. A failed answer leaves the ones that are here. */
export function LastScenes({ scenes, failed, error, onRetry, shown, onShow, words }: Props) {
  const { lang } = useLang();
  return (
    <section className="room-last" aria-label={words.historyRegion}>
      <h2>{words.historyTitle}</h2>
      {scenes?.length ? (
        <ul>
          {scenes.map((one) => (
            <li key={one.id}>
              <button type="button" onClick={() => onShow(one)} aria-pressed={one.id === shown} aria-label={words.reopenScene(one.prompt)}>
                <img src={one.address} alt="" loading="lazy" />
                <span><span dir="auto">{one.prompt}</span>{one.id === shown && <b className="badge" data-tone="strong">{words.showingNow}</b>}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : scenes ? <p>{words.historyEmpty}</p> : failed ? <Failed onRetry={onRetry}>{errorText(error, lang)}</Failed> : <Waiting rows={1} />}
    </section>
  );
}
