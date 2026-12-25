import { ArrowUpRight, ChevronDown, Clock, MapPin, Phone, Smartphone, type LucideIcon } from 'lucide-react';
import { lazy, Suspense, useMemo, useState, type ComponentType } from 'react';
import { api } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useDark } from '../lib/theme';
import { useTitle } from '../lib/title';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import '../styles/reading.css';

type Branch = {
  id: number; name: string; address: string | null; description: string | null; phone: string | null; landline: string | null;
  english_name: string | null; english_address: string | null; english_description: string | null; lat: number; lng: number;
  /** The hours in Damascus, the weekdays off (0 is Sunday), and whether it is open now by the server's clock. */
  opens: string; closes: string; off: number[]; open: boolean;
};
type MapProps = { en: boolean; dark: boolean; branches: Branch[]; selected: number; onSelect: (id: number) => void };

const load = () => api<{ branches: Branch[] }>('/customers/branches', { guest: true }).then((answer) => answer.branches);
const DAYS = { ar: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };

const NoMap = ({ en }: { en: boolean }) => <p role="status">{en ? 'Map unavailable.' : 'تعذّر تحميل الخريطة.'}</p>;
// The map's code is most of this page, so the list comes first and the map follows into its place.
const BranchMap = lazy(() => (import('@shared/BranchMap.jsx') as Promise<{ default: ComponentType<MapProps> }>).catch((error: unknown) => {
  console.error('Branches: the code of the map did not load', { message: error instanceof Error ? error.message : String(error) });
  return { default: NoMap };
}));

/** Each number has its own icon and no visible label (the owner, 2026-12-22). A screen reader hears which one it is. */
const Call = ({ icon: Icon, label, number }: { icon: LucideIcon; label: string; number: string }) => (
  <p><Icon aria-hidden /><a href={`tel:${number.replace(/\s/g, '')}`} aria-label={`${label} ${number}`}><bdi dir="ltr">{number}</bdi></a></p>
);

function Details({ branch }: { branch: Branch }) {
  const { t, lang } = useLang();
  const { address, description, opens, closes, off, phone, landline, lat, lng } = branch;
  const daysOff = off.map((day) => DAYS[lang][day]).join(t('، ', ', '));
  return (
    <div className="branch-details">
      {address && <p><MapPin aria-hidden /><bdi>{address}</bdi></p>}
      {description && <p className="branch-about" dir="auto">{description}</p>}
      <p><Clock aria-hidden /><span><bdi dir="ltr">{opens} – {closes}</bdi><small>{off.length ? t(`العطلة الأسبوعية، ${daysOff}`, `Closed on ${daysOff}`) : t('كل يوم', 'Every day')}</small></span></p>
      {phone && <Call icon={Smartphone} label={t('هاتف محمول', 'Mobile')} number={phone} />}
      {landline && <Call icon={Phone} label={t('هاتف أرضي', 'Landline')} number={landline} />}
      <a className="solid" href={`https://www.google.com/maps/dir/?api=1&destination=${lat}%2C${lng}`} target="_blank" rel="noreferrer">{t('الاتجاهات', 'Get directions')} <ArrowUpRight aria-hidden /></a>
    </div>
  );
}

function Directory({ branches }: { branches: Branch[] }) {
  const { t, lang } = useLang();
  const dark = useDark();
  const [choice, setChoice] = useState<number | null>(null);
  const selected = choice ?? branches[0].id;
  const choose = (id: number) => {
    setChoice(id);
    requestAnimationFrame(() => document.getElementById(`branch-${id}`)?.scrollIntoView({ block: 'nearest' }));
  };
  return (
    <div className="branches">
      <section aria-label={t('الفروع', 'Branches')}>
        {branches.map((branch, i) => {
          const chosen = branch.id === selected;
          return (
            <article className="branch" key={branch.id} id={`branch-${branch.id}`} data-chosen={chosen || undefined}>
              <h2>
                <button aria-expanded={chosen} onClick={() => choose(branch.id)}>
                  <span className="branch-number">{i + 1}</span>
                  <span className="branch-name"><bdi>{branch.name}</bdi><small data-open={branch.open || undefined}>{branch.open ? t('مفتوح الآن', 'Open now') : t('مغلق الآن', 'Closed now')}</small></span>
                  <ChevronDown aria-hidden />
                </button>
              </h2>
              {chosen && <Details branch={branch} />}
            </article>
          );
        })}
      </section>
      <div className="branch-map">
        <p className="branch-map-wait">{t('جارٍ التحميل…', 'Loading…')}</p>
        <Suspense fallback={null}><BranchMap key={`${lang}${dark}`} en={lang === 'en'} dark={dark} branches={branches} selected={selected} onSelect={choose} /></Suspense>
      </div>
    </div>
  );
}

export function Branches() {
  const { t, lang } = useLang();
  useTitle(t('فروعنا', 'Our branches'));
  // Asked for on every visit: the answer says who is open now.
  const { data, failed, retry } = useLoad('branch-directory', load, 0);
  const branches = useMemo(() => data?.map((one) => (lang === 'ar' ? one : {
    ...one, name: one.english_name || one.name, address: one.english_address || one.address, description: one.english_description || one.description,
  })), [data, lang]);
  return (
    <div className="page">
      <PageHead title={t('فروعنا', 'Our branches')}>{t('ساعات الدوام بتوقيت دمشق', 'All opening hours are in Damascus time')}</PageHead>
      {failed ? <Failed onRetry={retry}>{t('تعذّر تحميل الفروع.', 'Could not load branches.')}</Failed>
        : !branches ? <Waiting />
          : branches.length ? <Directory branches={branches} />
            : <Empty><p role="status">{t('لا توجد فروع للعرض حالياً.', 'No branches to show.')}</p></Empty>}
    </div>
  );
}
