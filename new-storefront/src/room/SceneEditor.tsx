import { CircleAlert } from 'lucide-react';
import { useLang } from '../lib/lang';
import { CatalogPicker } from './CatalogPicker';
import { Description } from './Description';
import { LastScenes } from './LastScenes';
import { PhotoBox } from './PhotoBox';
import { Stage } from './Stage';
import { useScene } from './useScene';
import { SCENE } from './words';
import '../styles/room.css';

/** The customer's photo of a product, or a product of the shop, in a place they describe. */
export function SceneEditor() {
  const { lang } = useLang(), words = SCENE[lang];
  const { chooser, field, place, ...scenes } = useScene(), { source, busy, problems, failure, choosing } = scenes;
  const trouble = problems.photo ?? problems.description ?? failure;
  return (
    <div className="page room">
      <div className="room-work">
        <section className="room-ask" aria-label={words.asking}>
          <header><h1>{words.title}</h1><p>{words.intro}</p></header>
          <PhotoBox scenes={scenes} chooser={chooser} words={words}>
            <button type="button" className="outline" onClick={scenes.choose} disabled={busy}>{words.fromShop}</button>
          </PhotoBox>
          <Description scenes={scenes} field={field} words={words} />
          {trouble && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {trouble}</p>}
        </section>
        <Stage ref={place} scenes={scenes} words={words} />
      </div>
      <LastScenes scenes={scenes} words={words} />
      {choosing && <CatalogPicker chosen={source && 'piece' in source ? source.piece.id : null} onPick={choosing.pick} onClose={choosing.cancel} words={words} />}
    </div>
  );
}
