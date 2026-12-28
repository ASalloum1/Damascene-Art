import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useNoQuestions } from '../account/storeRating';
import { useLang } from '../lib/lang';
import { usePageSurface } from '../lib/surface';
import { Help } from '../parts/Help';
import { useReading } from '../reading/useReading';
import { FAQ } from '../reading/words/faq';
import { READING } from '../reading/words/pages';
import '../styles/read.css';
import { SAGE } from './walls';

// Beside the questions there is room for an answer, so the first one is there from the start. Below them it would push the others away.
const beside = () => matchMedia('(min-width: 62em)').matches;

/** The questions are the page. The answer to the one that was asked stands in the light that falls through a window on the green wall: beside the questions, on a phone below its own. */
export function Faq() {
  const { t } = useLang(), { title, texts, at } = useReading(READING.faq, FAQ);
  useNoQuestions();
  usePageSurface(SAGE);
  // Where an answer leads, if it speaks of something that has a page.
  const ways: Record<string, [to: string, name: string]> = {
    handmade: ['/about', t('اقرأ المزيد عنّا', 'Read more about us')],
    'custom-orders': ['/custom-order', t('ابدأ طلباً مخصصاً', 'Start a custom order')],
    returns: ['/branches', t('شاهد الفروع ومواعيدها', 'See the branches and their hours')],
    damage: ['/contact', t('أرسل لنا الصور', 'Send us the photos')],
  };
  const [first] = useState(() => (beside() ? texts[0].id : null));
  const [asked, ask] = useState<{ at: string | null; id: string | null }>({ at: null, id: null });
  const open = asked.id !== null && asked.at === at ? asked.id : at ?? first;
  return (
    <div className="easy rd">
      <header className="rd-head"><h1>{title}</h1><p>{t('اضغط على سؤالك لتقرأ جوابه.', 'Press your question to read the answer.')}</p></header>
      <ul className="rd-asks">
        {texts.map((one) => {
          const here = one.id === open, way = ways[one.id];
          return (
            <li key={one.id} id={one.id} tabIndex={-1} data-open={here || undefined}>
              <h2 className="rd-ask"><button type="button" aria-expanded={here} aria-controls={`${one.id}-answer`} onClick={() => ask({ at, id: here && !beside() ? '' : one.id })}>{one.title} <ChevronDown aria-hidden /></button></h2>
              <div id={`${one.id}-answer`} className="rd-answer"><div>
                <p dir="auto">{one.text}</p>
                {way && <Link className="outline" to={way[0]}>{way[1]}</Link>}
              </div></div>
            </li>
          );
        })}
      </ul>
      <Help>{t('لم تجد سؤالك؟ اسألنا.', 'Your question is not here? Ask us.')}</Help>
    </div>
  );
}
