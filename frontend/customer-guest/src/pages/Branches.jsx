import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, ChevronDown, Clock, MapPin, Smartphone } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { LandlineIcon } from '../components/ContactIcons.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import './contact/surface.css';
import page from './ContactPage.module.css';
import button from '../components/Button.module.css';
import s from './Branches.module.css';

// The words BranchMap.jsx shows when the map's tiles do not load.
const MapUnavailable = ({ en }) => <p role="status">{en ? 'Map unavailable.' : 'تعذّر تحميل الخريطة.'}</p>;

// The map's code is most of this page, so the list draws first and the map follows into its place (#179).
const BranchMap = lazy(() => import('../../../shared/BranchMap.jsx').catch(error => {
  console.error('Branches: the code of the map did not load', { message: error?.message });
  return { default: MapUnavailable };
}));

const media = matchMedia('(prefers-color-scheme: dark)');
function subscribe(listener) {
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

// Owner 2026-12-22: each number has its own icon and no visible label; screen readers hear which one it is.
function ContactLine({ icon, label, number }) {
  return <div>{icon}
    <a href={'tel:' + number.replace(/\s/g, '')} aria-label={label + ' ' + number}><bdi dir="ltr">{number}</bdi></a></div>;
}

function Details({ branch, en }) {
  const { address, phone, landline, description, lat, lng, opens, closes, off } = branch;
  const days = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  return <div className={s.details}>
    {address && <div><MapPin size={17} aria-hidden="true"/><bdi>{address}</bdi></div>}
    {description && <p dir="auto">{description}</p>}
    <div><Clock size={17} aria-hidden="true"/><span>
      <bdi dir="ltr">{opens} – {closes}</bdi>
      <small>{off.length ? (en ? 'Closed on ' : 'العطلة الأسبوعية، ') + off.map(day => days[day]).join(en ? ', ' : '، ') : (en ? 'Every day' : 'كل يوم')}</small>
    </span></div>
    {phone && <ContactLine icon={<Smartphone size={17} aria-hidden="true"/>} label={en ? 'Mobile' : 'هاتف محمول'} number={phone}/>}
    {landline && <ContactLine icon={<LandlineIcon className={s.landlineIcon}/>} label={en ? 'Landline' : 'هاتف أرضي'} number={landline}/>}
    <a className={[button.btn, button.primary, button.md].join(' ')}
      href={'https://www.google.com/maps/dir/?api=1&destination=' + lat + '%2C' + lng}
      target="_blank" rel="noreferrer">{en ? 'Get directions' : 'الاتجاهات'} <ArrowUpRight size={18} aria-hidden="true"/></a>
  </div>;
}

function Name({ branch, index, en }) {
  return <>
    <span className={`centred-digits ${s.number}`}>{index + 1}</span>
    <span><bdi>{branch.name}</bdi>
      <small className={branch.open ? s.open : s.closed}>
        {branch.open ? (en ? 'Open now' : 'مفتوح الآن') : (en ? 'Closed now' : 'مغلق الآن')}
      </small>
    </span>
  </>;
}

function BranchDirectory({ branches, selected, choose, en, children }) {
  return <div className={s.split}>
    {children}
    <section className={s.directory} aria-label={en ? 'Branches' : 'الفروع'}>
      {branches.map((branch, index) => {
        const active = branch.id === selected;
        return <article key={branch.id} data-active={active} id={'branch-' + branch.id}>
          <h2 className={page.mainTitle}>
            <button type="button" className={s.heading} aria-expanded={active} onClick={() => choose(branch.id)}>
              <Name branch={branch} index={index} en={en}/><ChevronDown size={18} aria-hidden="true"/>
            </button>
          </h2>
          {active && <Details branch={branch} en={en}/>}
        </article>;
      })}
    </section>
  </div>;
}

export default function Branches() {
  const { preferences: { language, theme } } = useAuthPreferences();
  const en = language === 'en';
  const systemDark = useSyncExternalStore(subscribe, () => media.matches);
  const dark = theme === 'system' ? systemDark : theme === 'dark';
  const [data, setData] = useState(null);
  const [attempt, retry] = useState(0);
  const [choice, setChoice] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/customers/branches', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error(String(response.status));
      const { branches } = await response.json();
      setData(branches);
    }).catch(() => { if (!controller.signal.aborted) setData(false); });
    return () => controller.abort();
  }, [attempt]);
  const branches = useMemo(() => (data || []).map(b => ({
    ...b, name: (en && b.english_name) || b.name, address: (en && b.english_address) || b.address,
    description: (en && b.english_description) || b.description,
  })), [data, en]);
  const selected = choice ?? branches[0]?.id;
  function choose(id) {
    setChoice(id);
    requestAnimationFrame(() => document.getElementById('branch-' + id)?.scrollIntoView({ block: 'nearest' }));
  }
  return <div className={'support-surface ' + page.page} dir={en ? 'ltr' : 'rtl'} lang={language} data-auth-theme={theme}>
    <div className={page.inner}>
      <header className={page.hero}>
        <h1 className={page.title}>{en ? 'Our branches' : 'فروعنا'}</h1>
        <p className={page.muted}>{en ? 'All opening hours are in Damascus time' : 'ساعات الدوام بتوقيت دمشق'}</p>
      </header>
      {branches.length ? <BranchDirectory branches={branches} selected={selected} choose={choose} en={en}>
        <div className={s.map}>
          <Suspense fallback={null}>
            <BranchMap key={language + dark} en={en} dark={dark} branches={branches} selected={selected} onSelect={choose}/>
          </Suspense>
        </div>
      </BranchDirectory> : data === false ? <LoadErrorCard title={en ? 'Could not load branches.' : 'تعذّر تحميل الفروع.'}
        retryLabel={en ? 'Try again' : 'إعادة المحاولة'} onRetry={() => {setData(null); retry(n => n + 1);}}/> : <p role="status">{data ? (en ? 'No branches to show.' : 'لا توجد فروع للعرض حالياً.') : (en ? 'Loading…' : 'جارٍ التحميل…')}</p>}
    </div>
  </div>;
}
