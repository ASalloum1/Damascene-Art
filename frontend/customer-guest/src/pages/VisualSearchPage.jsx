// PROTOTYPE ONLY (#252, round 2): the owner chose visual search C «المقارنة». The switcher
// compares two captions for the closest product: C1 smaller over the photo, C2 under it.
import { lazy } from 'react';
import { createVariantPage } from '../prototype/createVariantPage.jsx';

const VisualSearchC = lazy(() => import('./prototype-252/visual-search/VisualSearchC.jsx'));

function CompactCaption(props) {
  return <VisualSearchC {...props} caption="compact" />;
}

function CaptionBelow(props) {
  return <VisualSearchC {...props} caption="below" />;
}

const VISUAL_SEARCH_STATES = ['loading', 'slow', 'empty', 'unavailable', 'limit', 'error'];
const VisualSearchVariants = createVariantPage('visual-search', [
  { key: 'C1', name: { ar: 'وصف أصغر فوق الصورة', en: 'Smaller caption on the photo' }, Component: CompactCaption },
  { key: 'C2', name: { ar: 'الوصف تحت الصورة', en: 'Caption under the photo' }, Component: CaptionBelow },
], { states: VISUAL_SEARCH_STATES });

export default function VisualSearchPage(props) {
  return <VisualSearchVariants {...props} />;
}
