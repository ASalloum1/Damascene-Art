import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import '../styles/about.css';
import { Door } from './Door';
import { MadeByHand } from './Made';
import { Room } from './Room';

export function About() {
  const { t } = useLang();
  useTitle(t('من نحن', 'About us'));
  return <><Room /><MadeByHand /><Door /></>;
}
