import { CircleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { useLang } from '../lib/lang';
import { calm } from '../lib/near';
import { useTitle } from '../lib/title';
import { CatalogPicker } from './CatalogPicker';
import { Description } from './Description';
import { LastScenes } from './LastScenes';
import { PhotoBox } from './PhotoBox';
import { Stage } from './Stage';
import { useScene } from './useScene';
import { SCENE, sceneError } from './words';
import '../styles/room.css';

/** The customer's photo of a product, or a product of the shop, in a place they describe. */
export function SceneEditor() {
  const { t, lang } = useLang(), words = SCENE[lang];
  const { source, choose, prompt, setPrompt, scene, show, busy, trouble, wait, ready, generate, last } = useScene();
  const [picking, setPicking] = useState(false);
  const stage = useRef<HTMLElement>(null);
  useTitle(t('محرّر المشهد', 'Scene Editor'));
  // On a phone the picture stands under the fields, out of sight.
  const look = () => stage.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  return (
    <div className="page room">
      <div className="room-work">
        <section className="room-ask" aria-label={words.controls}>
          <header><h1>{words.title}</h1><p>{words.subtitle}</p></header>
          <PhotoBox source={source} onChange={choose} busy={busy} words={words}>
            <button type="button" className="outline" onClick={() => setPicking(true)} disabled={busy}>{words.catalogButton}</button>
          </PhotoBox>
          <Description value={prompt} onChange={setPrompt} busy={busy} wait={wait} ready={ready} onGenerate={() => { void generate(); look(); }} words={words} />
          {trouble && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {typeof trouble === 'string' ? words[trouble] : sceneError(trouble.error, lang)}</p>}
        </section>
        <Stage ref={stage} source={source} scene={scene} busy={busy} words={words} />
      </div>
      <LastScenes scenes={last.data} failed={last.failed} error={last.error} onRetry={last.retry} shown={scene?.id} onShow={(one) => { show(one); look(); }} words={words} />
      {picking && <CatalogPicker chosen={source && 'piece' in source ? source.piece.id : null} onPick={(piece) => { choose({ piece }); setPicking(false); }} onClose={() => setPicking(false)} words={words} />}
    </div>
  );
}
