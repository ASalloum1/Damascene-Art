import { Print } from './Print';
import { RETURNS } from './words/returns';

const TITLE = { ar: 'سياسة الإرجاع', en: 'Return Policy' };
export const ReturnPolicy = () => <Print tab={TITLE} title={TITLE} parts={RETURNS} />;
