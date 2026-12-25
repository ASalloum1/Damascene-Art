import { useNoQuestions } from '../account/storeRating';
import { useLang } from '../lib/lang';
import { Help } from '../parts/Help';
import { useReading } from '../reading/useReading';
import { READING } from '../reading/words/pages';
import { PRIVACY } from '../reading/words/privacy';
import '../styles/read.css';

/** Four short texts. The one that answers "who gets it?" is one sentence, and it is the size of an answer. */
export function Privacy() {
  const { t } = useLang(), { title, texts } = useReading(READING.privacy, PRIVACY);
  useNoQuestions();
  return (
    <div className="easy rd">
      <header className="rd-head"><h1>{title}</h1></header>
      <div className="rd-privacy">
        {texts.map((one) => (
          <section key={one.id} id={one.id} tabIndex={-1} aria-labelledby={`${one.id}-title`}>
            <h2 className="rd-name" id={`${one.id}-title`}>{one.title}</h2>
            <p dir="auto">{one.text}</p>
          </section>
        ))}
      </div>
      <Help>{t('اسألنا عن بياناتك متى شئت.', 'Ask us about your data any time.')}</Help>
    </div>
  );
}
