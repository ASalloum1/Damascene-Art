import { Print } from './Print';
import { READING } from './words/pages';
import { RETURNS } from './words/returns';

export const ReturnPolicy = () => <Print page={READING.returns} parts={RETURNS} />;
