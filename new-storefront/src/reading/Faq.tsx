import { Print } from './Print';
import { FAQ } from './words/faq';
import { READING } from './words/pages';

export const Faq = () => <Print page={READING.faq} parts={FAQ} />;
