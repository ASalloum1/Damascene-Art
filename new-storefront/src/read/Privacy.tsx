import { useNoQuestions } from '../account/storeRating';
import { useLang } from '../lib/lang';
import { usePageSurface } from '../lib/surface';
import { Help } from '../parts/Help';
import { useReading } from '../reading/useReading';
import { READING } from '../reading/words/pages';
import { PRIVACY } from '../reading/words/privacy';
import '../styles/read.css';
import { ROSE } from './walls';

/** Four short texts, read one after the other on the same rose as the return policy. None is larger than the others: this page informs, it does not advertise. */
export function Privacy() {
  const { t } = useLang(), { title, texts } = useReading(READING.privacy, PRIVACY);
  useNoQuestions();
  usePageSurface(ROSE);
  return (
    <div className="easy rd">
      <header className="rd-head"><h1>{title}</h1></header>
      <div className="rd-parts">
        {texts.map((one) => (
          <section key={one.id} id={one.id} tabIndex={-1} aria-labelledby={`${one.id}-title`}>
            <h2 id={`${one.id}-title`}>{one.title}</h2>
            <p dir="auto">{one.text}</p>
          </section>
        ))}
      </div>
      <Help>{t('اسألنا عن بياناتك متى شئت.', 'Ask us about your data any time.')}</Help>
    </div>
  );
}
