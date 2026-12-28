import { useNoQuestions } from '../account/storeRating';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { Help } from '../parts/Help';
import '../styles/about.css';
import { Door } from './Door';
import { MadeByHand } from './Made';
import { Room } from './Room';

export function About() {
  const { t } = useLang();
  useNoQuestions();
  useTitle(t('من نحن', 'About us'));
  return <div className="easy"><Room /><MadeByHand /><Door /><Help>{t('اسألنا عن أي منتج أو عن الطريق إلينا.', 'Ask us about any product, or about the way to us.')}</Help></div>;
}
