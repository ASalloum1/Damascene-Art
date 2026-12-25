import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useNoQuestions } from '../account/storeRating';
import { useLang } from '../lib/lang';
import { Help } from '../parts/Help';
import { useReading } from '../reading/useReading';
import { FAQ } from '../reading/words/faq';
import { READING } from '../reading/words/pages';
import '../styles/read.css';

// Beside the questions there is room for an answer, so the first one is there from the start. Below them it would push the others away.
const beside = () => matchMedia('(min-width: 62em)').matches;

/** The questions are large, and all of them stand on the first screen. The shop answers beside the one that was asked, on a phone below it. */
export function Faq() {
  const { t } = useLang(), { title, texts, at } = useReading(READING.faq, FAQ);
  useNoQuestions();
  const [first] = useState(() => (beside() ? texts[0].id : null));
  const [asked, ask] = useState<{ at: string | null; id: string | null }>({ at: null, id: null });
  const open = asked.id !== null && asked.at === at ? asked.id : at ?? first;
  return (
    <div className="easy rd">
      <header className="rd-head"><h1>{title}</h1><p>{t('اضغط على سؤالك لتقرأ جوابه.', 'Press your question to read the answer.')}</p></header>
      <ul className="rd-asks">
        {texts.map((one) => {
          const here = one.id === open;
          return (
            <li key={one.id} id={one.id} tabIndex={-1} data-open={here || undefined}>
              <h2 className="rd-ask"><button type="button" aria-expanded={here} aria-controls={`${one.id}-answer`} onClick={() => ask({ at, id: here && !beside() ? '' : one.id })}>{one.title} <ChevronDown aria-hidden /></button></h2>
              <p id={`${one.id}-answer`} className="rd-answer" dir="auto">{one.text}</p>
            </li>
          );
        })}
      </ul>
      <Help>{t('لم تجد سؤالك؟ اسألنا.', 'Your question is not here? Ask us.')}</Help>
    </div>
  );
}
