import { Print } from './Print';
import { PRIVACY } from './words/privacy';

export const Privacy = () => <Print tab={{ ar: 'الخصوصية', en: 'Privacy Policy' }} title={{ ar: 'سياسة الخصوصية والشروط', en: 'Privacy Policy and Terms' }} parts={PRIVACY} />;
