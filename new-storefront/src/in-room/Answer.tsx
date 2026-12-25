import { useEffect, type RefObject } from 'react';
import { Download } from 'lucide-react';
import { useLang } from '../lib/lang';
import { calm } from '../lib/near';
import { Relief } from '../parts/Relief';
import { Failed } from '../parts/States';
import type { SceneMaking } from '../room/useScene';
import { SCENE } from '../room/words';

type Making = Omit<SceneMaking, 'chooser' | 'field' | 'place'>;

/** The picture. While it is made, its place is carved in the wall, and then it takes its colour. */
export function Answer({ making, place, picture, again }: { making: Making; place: RefObject<HTMLElement | null>; picture: string | null; again: () => void }) {
  const { t, lang } = useLang(), words = SCENE[lang], { scene, busy, arriving } = making;
  // Its place opens under the button that was pressed, which on a phone is at the end of the screen.
  useEffect(() => { if (busy) place.current?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); }, [busy, place]);
  return (
    <section ref={place} className="rm-answer" aria-label={words.result} data-is={busy ? 'busy' : scene ? 'here' : undefined}>
      <p className={busy || arriving ? 'rm-news' : 'sr'} role="status">{making.news}</p>
      {busy ? (
        <><Relief className="rm-coming" src={picture} ratio={4 / 3} eager /><p className="rm-may">{words.mayLeave}</p></>
      ) : scene && (
        <figure key={scene.id}>
          <img src={scene.address} alt={scene.prompt || words.scene} width={1195} height={896} />
          <figcaption>
            <blockquote dir="auto">{scene.prompt}</blockquote>
            <div className="rm-ways">
              <button type="button" className="solid" onClick={making.order}>{words.order}</button>
              <button type="button" className="outline" onClick={making.save}><Download aria-hidden /> {words.save}</button>
              <button type="button" className="outline" onClick={again}>{t('جرّب مكاناً آخر', 'Try another place')}</button>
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
        <ul>{last.all.map((one) => (
          <li key={one.id}><button type="button" aria-pressed={one.id === scene?.id} aria-label={words.showAgain(one.prompt)} onClick={() => show(one)}>
            <img src={one.address} alt="" loading="lazy" /><span dir="auto">{one.prompt}</span>{one.id === scene?.id && <small>{words.shownNow}</small>}
          </button></li>
        ))}</ul>
      )}
    </section>
  );
}
