import { Print } from './Print';
import { ABOUT, ABOUT_NAMES } from './words/about';

export const About = () => <Print tab={ABOUT_NAMES.link} title={ABOUT_NAMES.title} line={ABOUT_NAMES.intro} parts={ABOUT} />;
