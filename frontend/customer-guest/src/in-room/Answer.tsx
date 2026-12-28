import { useEffect, useState, type RefObject } from 'react';
import { Download } from 'lucide-react';
import { useLang } from '../lib/lang';
import { calm } from '../lib/near';
import { Relief } from '../parts/Relief';
import { Failed } from '../parts/States';
import { sceneName } from '../room/scenes';
import type { SceneMaking } from '../room/useScene';
import { SCENE } from '../room/words';

type Making = Omit<SceneMaking, 'chooser' | 'taker' | 'field' | 'answer'>;
/** Wider or narrower than this, the server gives the nearest shape that the model can draw. */
const drawn = (shape: number) => Math.min(21 / 9, Math.max(9 / 16, shape));

/** The time since the customer asked, as 0:12. It shows that the work goes on, also where nothing on the page may move. */
function Elapsed() {
  const [start] = useState(Date.now), [now, setNow] = useState(start), seconds = Math.floor((now - start) / 1000);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return <bdi className="rm-clock" dir="ltr" aria-hidden>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</bdi>;
}

/** The picture. While it is made, the customer's place is carved in the wall, and then it takes its colour. `shape`: its width by its height. */
export function Answer({ making, place, picture, shape, again }: { making: Making; place: RefObject<HTMLElement | null>; picture: string | null; shape: number; again: () => void }) {
  const { t, lang } = useLang(), words = SCENE[lang], { scene, busy, arriving } = making;
  // Its place opens under the button that was pressed, which on a phone is at the end of the screen.
  useEffect(() => { if (busy) place.current?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); }, [busy, place]);
  return (
    <section ref={place} className="rm-answer" aria-label={words.result} data-is={busy ? 'busy' : scene ? 'here' : undefined}>
      <div className="rm-told"><p className={busy || arriving ? 'rm-news' : 'sr'} role="status">{making.news}</p>{busy && <Elapsed />}</div>
      {busy ? (
        <><Relief className="rm-coming" src={picture} ratio={drawn(shape)} eager /><p className="rm-may">{words.mayLeave}</p></>
      ) : scene && (
        <figure key={scene.id}>
          <img src={scene.address} alt={sceneName(scene, lang)} width={Math.round(896 * drawn(shape))} height={896} />
          <figcaption>
            {scene.prompt.trim() ? <blockquote dir="auto">{scene.prompt}</blockquote> : <p className="rm-name">{words.scene}</p>}
            <div className="rm-ways">
              <button type="button" className="solid" onClick={making.order}>{words.order}</button>
              <button type="button" className="outline" onClick={making.save}><Download aria-hidden /> {words.save}</button>
              <button type="button" className="outline" onClick={again}>{words.another}</button>
            </div>
            <p className="rm-true">{t('صورة تقريبية من صنع الذكاء الاصطناعي. قد يختلف فيها قياس المنتج أو تفاصيله عن الحقيقة.', 'An approximate picture made by AI. The size of the product or its details can differ from the real one.')}</p>
          </figcaption>
        </figure>
      )}
    </section>
  );
}

/** The last pictures of this customer, the newest first. */
export function Last({ making: { last, scene, show } }: { making: Making }) {
  const { lang } = useLang(), words = SCENE[lang];
  if (last.state === 'loading' || (last.state === 'ready' && !last.all.length)) return null;
  return (
    <section className="rm-last" aria-labelledby="rm-last">
      <h2 id="rm-last">{words.last}</h2>
      {last.problem ? <Failed onRetry={last.retry}>{last.problem}</Failed> : (
        <ul>{last.all.map((one, at) => (
          <li key={one.id}><button type="button" aria-pressed={one.id === scene?.id} aria-label={words.showAgain(sceneName(one, lang), one.prompt.trim() ? undefined : at + 1)} onClick={() => show(one)}>
            <img src={one.address} alt="" loading="lazy" /><span dir="auto">{sceneName(one, lang)}</span>{one.id === scene?.id && <small>{words.shownNow}</small>}
          </button></li>
        ))}</ul>
      )}
    </section>
  );
}
