import '../styles/repair.css';
import { useLang } from '../lib/lang';
import { Broken } from './Broken';

/** What the store received with a request to repair a box, each picture with its name. */
export function SentPictures({ of: { photo, marked, result } }: { of: { photo: string; marked: string | null; result: string | null } }) {
  const { t } = useLang(), all = [
    { src: photo, name: t('صورتك', 'Your photo') },
    ...(marked ? [{ src: marked, name: t('مكان الكسر', 'The broken place') }] : []),
    ...(result ? [{ src: result, name: t('التصوّر المقترح', 'The suggested picture') }] : []),
  ];
  return <><ul className="rp-sent">{all.map((one) => <li key={one.name}><Broken src={one.src} alt={one.name} /><span>{one.name}</span></li>)}</ul>{!result && <p>{t('أرسلته من دون تصوّر مقترح.', 'You sent it without a suggested picture.')}</p>}</>;
}
