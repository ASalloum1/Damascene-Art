import { useNoQuestions } from '../account/storeRating';
import { usePageSurface } from '../lib/surface';

/** Every screen of the repair lies on the blue wood under the box of the example, also when the customer's photo has other colours. Nothing else asks for attention there. */
const WOOD = { h: 226, c: 0.024, x: 0.5, y: 0.5 };
export function useTable() { useNoQuestions(); usePageSurface(WOOD); }
