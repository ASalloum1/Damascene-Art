import { Print } from './Print';
import { ABOUT } from './words/about';

export const About = () => <Print tab={{ ar: 'من نحن', en: 'About Us' }} title={{ ar: 'رحلتنا', en: 'Our story' }} line={{ ar: 'عبق دمشق وأصالة حِرَفها', en: 'The craft traditions of Damascus' }} parts={ABOUT} />;
