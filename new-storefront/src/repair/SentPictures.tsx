import '../styles/repair.css';
import { useLang } from '../lib/lang';
import { Broken } from './Broken';

/** What the store received with a request to repair a box, each picture with its name. */
export function SentPictures({ of: { photo, place, result, ratio } }: { of: { photo: string; place: string | null; result: string | null; ratio: number } }) {
  const { t } = useLang(), all = [
    { src: photo, place: null, name: t('صورتك', 'Your photo') },
    ...(place ? [{ src: photo, place, name: t('مكان الكسر', 'The broken place') }] : []),
    ...(result ? [{ src: result, place: null, name: t('التصوّر المقترح', 'The suggested picture') }] : []),
  ];
  return <><ul className="rp-sent">{all.map((one) => <li key={one.name}><Broken src={one.src} place={one.place} ratio={ratio} alt={one.name} /><span>{one.name}</span></li>)}</ul>{!result && <p>{t('أرسلته من دون تصوّر مقترح.', 'You sent it without a suggested picture.')}</p>}</>;
}
