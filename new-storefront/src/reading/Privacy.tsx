import { Print } from './Print';
import { READING } from './words/pages';
import { PRIVACY } from './words/privacy';

export const Privacy = () => <Print page={READING.privacy} parts={PRIVACY} />;
