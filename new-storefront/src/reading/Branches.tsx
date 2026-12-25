import { ArrowUpRight, ChevronDown, Clock, MapPin, Phone, Smartphone, type LucideIcon } from 'lucide-react';
import type { RefObject } from 'react';
import { useLang } from '../lib/lang';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import { BranchMap } from './BranchMap';
import { useBranches, type Branch } from './useBranches';
import { BRANCHES, type BranchWords } from './words/branches';
import '../styles/reading.css';

/** Each number has its own icon and no visible label (the owner, 2026-12-22). A screen reader hears which one it is. */
const Call = ({ icon: Icon, label, line }: { icon: LucideIcon; label: string; line: { text: string; href: string } }) => (
  <p><Icon aria-hidden /><a href={line.href} aria-label={`${label} ${line.text}`}><bdi dir="ltr">{line.text}</bdi></a></p>
);

function Details({ branch: { address, description, hours, days, mobile, landline, directions }, words }: { branch: Branch; words: BranchWords }) {
  return (
    <div className="branch-details">
      {address && <p><MapPin aria-hidden /><bdi>{address}</bdi></p>}
      {description && <p className="branch-about" dir="auto">{description}</p>}
      <p><Clock aria-hidden /><span><bdi>{hours}</bdi><small>{days}</small></span></p>
      {mobile && <Call icon={Smartphone} label={words.mobile} line={mobile} />}
      {landline && <Call icon={Phone} label={words.landline} line={landline} />}
      <a className="solid" href={directions} target="_blank" rel="noreferrer">{words.directions} <ArrowUpRight aria-hidden /></a>
    </div>
  );
}

type Props = { branches: Branch[]; selected: number; choose: (id: number) => void; place: RefObject<HTMLElement | null>; words: BranchWords };
function Directory({ branches, selected, choose, place, words }: Props) {
  return (
    <div className="branches">
      <section aria-label={words.branches}>
        {branches.map((branch) => {
          const chosen = branch.id === selected;
          return (
            <article className="branch" key={branch.id} ref={chosen ? place : undefined} data-chosen={chosen || undefined}>
              <h2>
                <button aria-expanded={chosen} onClick={() => choose(branch.id)}>
                  <span className="branch-number">{branch.number}</span>
                  <span className="branch-name"><bdi>{branch.name}</bdi><small data-open={branch.open || undefined}>{branch.open ? words.openNow : words.closedNow}</small></span>
                  <ChevronDown aria-hidden />
                </button>
              </h2>
              {chosen && <Details branch={branch} words={words} />}
            </article>
          );
        })}
      </section>
      <BranchMap className="branch-map" branches={branches} chosen={selected} onChoose={choose} waiting={<p className="branch-map-wait">{words.mapLoading}</p>} />
    </div>
  );
}

export function Branches() {
  const { lang } = useLang(), words = BRANCHES[lang];
  const { state, retry, all, chosen, choose, place } = useBranches();
  return (
    <div className="page">
      <PageHead title={words.title}>{words.timeZone}</PageHead>
      {state === 'failed' ? <Failed onRetry={retry}>{words.failed}</Failed>
        : state === 'loading' ? <Waiting />
          : all.length ? <Directory branches={all} selected={(chosen ?? all[0]).id} choose={choose} place={place} words={words} />
            : <Empty><p role="status">{words.none}</p></Empty>}
    </div>
  );
}
