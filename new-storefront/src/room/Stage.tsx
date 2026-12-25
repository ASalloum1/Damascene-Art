import { ArrowLeft, ArrowRight, Download } from 'lucide-react';
import { useState, type CSSProperties, type Ref } from 'react';
import { useNavigate } from 'react-router';
import { useLang } from '../lib/lang';
import { handOverScene } from '../requests/scene';
import { Photo } from './Photo';
import { markUsed, saveScene, type Scene, type Source } from './scenes';
import type { SceneWords } from './words';

type Props = { ref: Ref<HTMLElement>; source: Source | null; scene: Scene | null; busy: boolean; words: SceneWords };
/** A frame on the wall that keeps its size: the chosen photo waits in it, and the scene opens around it. */
export function Stage({ ref, source, scene, busy, words }: Props) {
  return (
    <section className="room-stage" ref={ref} aria-label={words.preview} aria-busy={busy || undefined}>
      <div className="room-frame">
        {scene && !busy ? <Made key={scene.address} scene={scene} words={words} /> : (
          <div className="room-bare" data-busy={busy || undefined}>
            {source && <span className="room-guest"><Photo source={source} /></span>}
            {!busy && <p>{words.resultEmpty}</p>}
          </div>
        )}
      </div>
      <p className="room-making" role="status">{busy ? <><strong>{words.resultLoading}</strong> {words.resultLoadingSub}</> : null}</p>
    </section>
  );
}

function Made({ scene, words }: { scene: Scene; words: SceneWords }) {
  const { lang } = useLang(), go = useNavigate();
  // Width by height of the scene, known when it has loaded. The whole scene fits in the frame, whatever its shape.
  const [shape, setShape] = useState<number | null>(null);
  const order = () => { handOverScene(scene.id, { url: scene.address, prompt: scene.prompt }); markUsed(scene); void go('/custom-order'); };
  const On = lang === 'ar' ? ArrowLeft : ArrowRight;
  return (
    <div className="room-made" data-ready={shape ? true : undefined} data-tall={(shape ?? 1) < 1 || undefined} style={{ '--shape': shape ?? 4 / 3 } as CSSProperties}>
      <img src={scene.address} alt={words.resultAlt} onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setShape(naturalWidth / naturalHeight || 4 / 3)} onError={() => setShape(4 / 3)} />
      <div className="room-do">
        <button type="button" className="solid" onClick={order}>{words.useForOrder} <On aria-hidden /></button>
        <button type="button" className="round" onClick={() => void saveScene(scene)} aria-label={words.download} title={words.download}><Download aria-hidden /></button>
      </div>
    </div>
  );
}
