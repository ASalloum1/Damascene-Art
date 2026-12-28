import { useMemo, useState, type RefObject } from 'react';
import { useNoQuestions } from '../account/storeRating';
import { useLang } from '../lib/lang';
import { surfaceStyle, usePageSurface, type Surface } from '../lib/surface';
import { Help } from '../parts/Help';
import { BranchMap } from '../reading/BranchMap';
import { useBranches, type Branch, type Hour } from '../reading/useBranches';
import { BRANCHES } from '../reading/words/branches';
import { Still, stillOf } from './Still';
import '../styles/relief.css';
import '../styles/visit.css';

// The evening on the wall, from an approved photo, the box on the roof at dusk (scene-rooftop).
const EVENING = { h: 256, c: 0.037, x: 0.5, y: 0.5 };
// Each branch has a colour of its own, open or closed (the owner): the lamp of that photo, a garden, a rose, a deeper blue. Two that lie beside or below each other are never alike.
const TONES = [[66, 0.074], [146, 0.046], [18, 0.056], [262, 0.06]].map(([h, c]) => ({ h, c, x: 0.5, y: 0.5 }));
const NONE: Branch[] = [];
const at = ({ number, half }: Hour) => `${number}\u00a0${half}`;

/** One branch, said the way a person says it: its name, whether it is open, and its day in one sentence. While it is open that word is a lit sign, as on the map. */
function OneBranch({ branch, tone, chosen, place }: { branch: Branch; tone: Surface; chosen: boolean; place?: RefObject<HTMLElement | null> }) {
  const { t, lang } = useLang(), words = BRANCHES[lang];
  const { id, name, address, description, open, days, opens, closes, mobile, landline, directions } = branch;
  return (
    <article ref={place} className="vs-one ground" style={surfaceStyle(tone)} data-chosen={chosen || undefined} aria-labelledby={`vs-${id}`}>
      <div className="vs-name">
        <h2 id={`vs-${id}`}><bdi>{name}</bdi></h2>
        <p data-open={open || undefined}>{open ? words.openNow : words.closedNow}</p>
      </div>
      <p className="vs-day"><span>{words.opensAt(at(opens))}{words.and.trim()}</span> <span>{words.closesAt(at(closes))}</span></p>
      <div className="vs-spot">
        <p>{days}</p>
        {address && <p className="vs-address"><bdi>{address}</bdi></p>}
        {description && <p className="vs-door" dir="auto">{description}</p>}
      </div>
      <div className="vs-go">
        <a className="solid" href={directions} target="_blank" rel="noreferrer">{t('دلّني على الطريق', 'Get directions')}<span className="sr"> <bdi>{name}</bdi></span></a>
        <ul>{[[words.mobile, mobile], [words.landline, landline]].map(([kind, line]) => line && typeof line === 'object' && (
          <li key={String(kind)}>{String(kind)} <a className="link" href={line.href}><bdi dir="ltr">{line.text}</bdi></a></li>
        ))}</ul>
      </div>
    </article>
  );
}

/** Where is the shop, and is it open? The city in the evening is the wall of the page, with the branches on it; below, each one tells its day, side by side. */
export function Branches() {
  const { t, lang } = useLang(), words = BRANCHES[lang];
  const { state, retry, all, chosen, choose, place } = useBranches();
  useNoQuestions();
  usePageSurface(EVENING);
  // On a weak connection the picture comes first: the live map, which weighs far more, is asked for only when the picture is here or cannot come.
  const [picture, setPicture] = useState<'coming' | 'here' | 'broken'>('coming'), still = useMemo(() => stillOf(all), [all]);
  const open = all.filter((one) => one.open);
  return (
    <div className="easy vs">
      <header className="vs-head">
        <h1>{words.title}</h1>
        <div>
          {all.length > 1 && <p className="vs-sum">{open.length === 0 ? t('كل الفروع مغلقة الآن.', 'All branches are closed now.') : open.length === all.length ? t('كل الفروع مفتوحة الآن.', 'All branches are open now.') : <>{words.openNow}: {open.map(({ id, name }, i) => <span key={id}>{i > 0 && words.and}<bdi>{name}</bdi></span>)}.</>}</p>}
          {all.length > 0 && <p>{words.timeZone}.</p>}
        </div>
      </header>
      {state === 'failed' && <div className="vs-alone" role="alert"><p>{words.failed}</p><p>{t('تحقّق من اتصالك بالإنترنت ثم أعد المحاولة، أو اتصل بنا.', 'Check your internet connection and try again, or call us.')}</p><button type="button" className="solid" onClick={retry}>{t('إعادة المحاولة', 'Try again')}</button></div>}
      {state === 'ready' && all.length === 0 && <div className="vs-alone"><p>{words.none}</p></div>}
      {(all.length > 0 || state === 'loading') && (
        <section className="vs-wall" aria-label={t('الفروع على الخريطة', 'The branches on the map')}>
          <BranchMap className="vs-map" branches={still && picture === 'coming' ? NONE : all} chosen={chosen?.id ?? null} onChoose={choose} waiting={<p><span className="carved">{words.mapLoading}</span></p>}
            still={still && picture !== 'broken' && <Still still={still} chosen={chosen?.id ?? null} onChoose={choose} onHere={() => setPicture('here')} onBroken={() => setPicture('broken')} />} />
          {still && picture === 'coming' && <p className="vs-coming" role="status">{words.mapLoading}</p>}
          <p className="vs-fingers">{words.mapFingers}</p>
        </section>
      )}
      {all.length > 0 && <div className="vs-all">{all.map((one, i) => <OneBranch key={one.id} branch={one} tone={TONES[i % TONES.length]} chosen={one === chosen} place={one === chosen ? place : undefined} />)}</div>}
      <Help>{t('اسألنا عن الطريق إلى أي فرع.', 'Ask us about the way to any branch.')}</Help>
    </div>
  );
}
