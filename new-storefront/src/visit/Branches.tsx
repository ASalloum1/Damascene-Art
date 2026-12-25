import type { RefObject } from 'react';
import { useNoQuestions } from '../account/storeRating';
import { useLang } from '../lib/lang';
import { Help } from '../parts/Help';
import { BranchMap } from '../reading/BranchMap';
import { useBranches, type Branch, type Hour } from '../reading/useBranches';
import { BRANCHES } from '../reading/words/branches';
import '../styles/relief.css';
import '../styles/visit.css';

/** One end of the day, as large as the sign on a shop's door. The sentence beside it says the same to a screen reader. */
const End = ({ of: { number, half }, open }: { of: Hour; open: boolean }) => (
  <p className="vs-end" data-long={number.length > 2 || undefined} aria-hidden="true"><b className={open ? undefined : 'carved'}>{number}</b><span>{half}</span></p>
);

/** Between the hour it opens and the hour it closes stands the branch itself. Its hours have their colour while it is open; now that it is closed they are only carved. */
function Gate({ branch, first, chosen, place }: { branch: Branch; first: boolean; chosen: boolean; place?: RefObject<HTMLElement | null> }) {
  const { t, lang } = useLang(), words = BRANCHES[lang];
  const { id, name, address, description, open, hours, days, opens, closes, mobile, landline, directions } = branch;
  return (
    <article ref={place} className="vs-gate" data-chosen={chosen || undefined} aria-labelledby={`vs-${id}`}>
      <End of={opens} open={open} />
      <div className="vs-branch">
        <h2 id={`vs-${id}`}><bdi>{name}</bdi></h2>
        <p className="vs-now" data-open={open || undefined}>{open ? words.openNow : words.closedNow}</p>
        <p>{hours}<br />{days}</p>
        {address && <p className="vs-address"><bdi>{address}</bdi></p>}
        {description && <p className="vs-door" dir="auto">{description}</p>}
        <a className={first ? 'solid' : 'outline'} href={directions} target="_blank" rel="noreferrer">{t('دلّني على الطريق', 'Get directions')}<span className="sr"> {name}</span></a>
        <ul className="vs-calls">{[[words.mobile, mobile], [words.landline, landline]].map(([kind, line]) => line && typeof line === 'object' && (
          <li key={String(kind)}>{String(kind)} <a className="link" href={line.href}><bdi dir="ltr">{line.text}</bdi></a></li>
        ))}</ul>
      </div>
      <End of={closes} open={open} />
    </article>
  );
}

/** Is a branch open, and how do I get there? The hours are the picture of the page; the map below is a tool. */
export function Branches() {
  const { t, lang } = useLang(), words = BRANCHES[lang];
  const { state, retry, all, chosen, choose, place } = useBranches();
  useNoQuestions();
  const open = all.filter((one) => one.open), lead = chosen ?? open[0] ?? all[0];
  return (
    <div className="easy vs">
      <header className="vs-head">
        <h1>{words.title}</h1>
        <p>{t('متى يفتح كل فرع، وكيف تصل إليه.', 'When each branch is open, and how to get there.')}{all.length > 0 && <> {words.timeZone}.</>}</p>
        {all.length > 1 && <p className="vs-sum">{open.length === 0 ? t('كل الفروع مغلقة الآن.', 'All branches are closed now.') : open.length === all.length ? t('كل الفروع مفتوحة الآن.', 'All branches are open now.') : <>{words.openNow}{t(': ', ': ')}{open.map(({ id, name }, i) => <span key={id}>{i > 0 && words.and}<bdi>{name}</bdi></span>)}.</>}</p>}
      </header>
      {state === 'loading' && <div className="vs-gate" data-waiting><p className="vs-end"><b className="vs-hole" /></p><p className="vs-branch" role="status">{t('جارٍ التحميل…', 'Loading…')}</p><p className="vs-end"><b className="vs-hole" /></p></div>}
      {state === 'failed' && <div className="vs-alone" role="alert"><p>{words.failed}</p><p>{t('تحقّق من اتصالك بالإنترنت ثم أعد المحاولة، أو اتصل بنا.', 'Check your internet connection and try again, or call us.')}</p><button type="button" className="solid" onClick={retry}>{t('إعادة المحاولة', 'Try again')}</button></div>}
      {state === 'ready' && all.length === 0 && <div className="vs-alone"><p>{words.none}</p></div>}
      {all.map((one) => <Gate key={one.id} branch={one} first={one === lead} chosen={one === chosen} place={one === chosen ? place : undefined} />)}
      {all.length > 0 && (
        <section className="vs-where" aria-labelledby="vs-map">
          <h2 id="vs-map">{t('أين نحن على الخريطة', 'Where we are on the map')}</h2>
          <BranchMap className="vs-map" branches={all} chosen={chosen?.id ?? null} onChoose={choose} waiting={<p>{words.mapLoading}</p>} />
        </section>
      )}
      <Help>{t('اسألنا عن الطريق إلى أي فرع.', 'Ask us about the way to any branch.')}</Help>
    </div>
  );
}
