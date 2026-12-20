// /branches?variant=A compares a directory beside the map with B's map above all branch cards.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, ChevronDown, Clock, MapPin, Phone } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import BranchMap from '../../../shared/BranchMapPrototype.jsx';
import Switcher from '../../../shared/BranchPrototypeSwitcher.jsx';
import { useBranchPrototype } from '../../../shared/useBranchPrototype.js';
import './contact/surface.css';
import page from './ContactPage.module.css';
import button from '../components/Button.module.css';
import s from './BranchesPrototype.module.css';

const media = matchMedia('(prefers-color-scheme: dark)');
function subscribe(listener) {
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

function Details({ branch, en }) {
  const { address, phone, description, lat, lng, opens, closes, off } = branch;
  const days = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  return <div className={s.details}>
    {address && <div><MapPin size={17} aria-hidden="true"/><bdi>{address}</bdi></div>}
    {description && <p dir="auto">{description}</p>}
    <div><Clock size={17} aria-hidden="true"/><span>
      <bdi dir="ltr">{opens} – {closes}</bdi>
      <small>{off.length ? (en ? 'Closed on ' : 'العطلة الأسبوعية، ') + off.map(day => days[day]).join(en ? ', ' : '، ') : (en ? 'Every day' : 'كل يوم')}</small>
    </span></div>
    {phone && <div><Phone size={17} aria-hidden="true"/><a href={'tel:' + phone}><bdi dir="ltr">{phone}</bdi></a></div>}
    <a className={[button.btn, button.primary, button.md].join(' ')}
      href={'https://www.google.com/maps/dir/?api=1&destination=' + lat + '%2C' + lng}
      target="_blank" rel="noreferrer">{en ? 'Get directions' : 'الاتجاهات'} <ArrowUpRight size={18} aria-hidden="true"/></a>
  </div>;
}

function Name({ branch, index, en }) {
  return <>
    <span className={s.number}>{index + 1}</span>
    <span><bdi>{branch.name}</bdi>
      <small className={branch.open ? s.open : s.closed}>
        {branch.open ? (en ? 'Open now' : 'مفتوح الآن') : (en ? 'Closed now' : 'مغلق الآن')}
      </small>
    </span>
  </>;
}

function VariantA({ branches, selected, choose, en, children }) {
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

function VariantB({ branches, selected, choose, en, children }) {
  return <div className={s.overview}>
    {children}
    <div className={s.cards}>
      {branches.map((branch, index) => <article key={branch.id} data-active={branch.id === selected} id={'branch-' + branch.id}>
        <h2 className={page.mainTitle}>
          <button type="button" className={s.heading} aria-pressed={branch.id === selected} onClick={() => choose(branch.id)}>
            <Name branch={branch} index={index} en={en}/>
          </button>
        </h2>
        <Details branch={branch} en={en}/>
      </article>)}
    </div>
  </div>;
}

export default function BranchesPrototype() {
  const { preferences: { language, theme } } = useAuthPreferences();
  const en = language === 'en';
  const systemDark = useSyncExternalStore(subscribe, () => media.matches);
  const dark = theme === 'system' ? systemDark : theme === 'dark';
  const [variant, toggle] = useBranchPrototype();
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
    ...b, name: (en && b.name_en) || b.name, address: (en && b.address_en) || b.address,
    description: (en && b.description_en) || b.description,
  })), [data, en]);
  const selected = choice ?? branches[0]?.id;
  function choose(id) {
    setChoice(id);
    requestAnimationFrame(() => document.getElementById('branch-' + id)?.scrollIntoView({ block: 'nearest' }));
  }
  const Layout = variant === 'A' ? VariantA : VariantB;
  return <div className={'support-surface ' + page.page} dir={en ? 'ltr' : 'rtl'} lang={language} data-auth-theme={theme}>
    <Switcher variant={variant} onChange={toggle} en={en} label={variant === 'A' ? (en ? 'Directory' : 'قائمة جانبية') : (en ? 'Overview' : 'كل البطاقات')}/>
    <div className={page.inner}>
      <header className={page.hero}>
        <h1 className={page.title}>{en ? 'Our branches' : 'فروعنا'}</h1>
        <p className={page.muted}>{en ? 'All opening hours are in Damascus time' : 'ساعات الدوام بتوقيت دمشق'}</p>
      </header>
      {branches.length ? <Layout branches={branches} selected={selected} choose={choose} en={en}>
        <div className={s.map}>
          <BranchMap key={language + dark} en={en} dark={dark} branches={branches} selected={selected} onSelect={choose}/>
        </div>
      </Layout> : data === false ? <div role="alert">
        <p>{en ? 'Could not load branches.' : 'تعذّر تحميل الفروع.'}</p>
        <button className={[button.btn, button.md, button.primary].join(' ')} onClick={() => {setData(null); retry(n => n + 1);}}>
          {en ? 'Try again' : 'إعادة المحاولة'}
        </button>
      </div> : <p role="status">{data ? (en ? 'No branches to show.' : 'لا توجد فروع للعرض حالياً.') : (en ? 'Loading…' : 'جارٍ التحميل…')}</p>}
    </div>
  </div>;
}
