import { ArrowLeft, ArrowRight, Download } from 'lucide-react';
import { useState, type CSSProperties, type Ref } from 'react';
import { useLang } from '../lib/lang';
import { Photo } from './Photo';
import type { Scene } from './scenes';
import type { SceneMaking } from './useScene';
import type { SceneWords } from './words';

type Props = { ref: Ref<HTMLElement>; scenes: Pick<SceneMaking, 'source' | 'scene' | 'busy' | 'news' | 'save' | 'order'>; words: SceneWords };
/** A frame on the wall that keeps its size: the chosen photo waits in it, and the scene opens around it. */
export function Stage({ ref, scenes: { source, scene, busy, news, save, order }, words }: Props) {
  return (
    <section className="room-stage" ref={ref} aria-label={words.result} aria-busy={busy || undefined}>
      <div className="room-frame">
        {scene && !busy ? <Made key={scene.address} scene={scene} save={save} order={order} words={words} /> : (
          <div className="room-bare" data-busy={busy || undefined}>
            {source && <span className="room-guest"><Photo source={source} /></span>}
            {!busy && <p>{words.how}</p>}
          </div>
        )}
      </div>
      <p className="room-making" role="status">{news}</p>
    </section>
  );
}

function Made({ scene, save, order, words }: { scene: Scene; save: () => void; order: () => void; words: SceneWords }) {
  const { lang } = useLang();
  // Width by height of the scene, known when it has loaded. The whole scene fits in the frame, whatever its shape.
  const [shape, setShape] = useState<number | null>(null);
  const On = lang === 'ar' ? ArrowLeft : ArrowRight;
  return (
    <div className="room-made" data-ready={shape ? true : undefined} data-tall={(shape ?? 1) < 1 || undefined} style={{ '--shape': shape ?? 4 / 3 } as CSSProperties}>
      <img src={scene.address} alt={words.scene} onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setShape(naturalWidth / naturalHeight || 4 / 3)} onError={() => setShape(4 / 3)} />
      <div className="room-do">
        <button type="button" className="solid" onClick={order}>{words.order} <On aria-hidden /></button>
        <button type="button" className="round" onClick={save} aria-label={words.save} title={words.save}><Download aria-hidden /></button>
      </div>
    </div>
  );
}
