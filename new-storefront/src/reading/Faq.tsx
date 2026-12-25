import { Print } from './Print';
import { FAQ } from './words/faq';

export const Faq = () => <Print tab={{ ar: 'الأسئلة الشائعة', en: 'FAQ' }} title={{ ar: 'الأسئلة الشائعة', en: 'Frequently asked questions' }} parts={FAQ} />;
