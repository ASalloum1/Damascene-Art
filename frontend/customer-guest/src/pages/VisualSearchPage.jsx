// PROTOTYPE ONLY (#252, round 3): the owner chose visual search C «المقارنة» with caption C1
// (one row on the photo), so the page renders C directly, without the variant switcher.
// `?state=` still forces a state (useVisualSearchScreen reads it).
import VisualSearchC from './prototype-252/visual-search/VisualSearchC.jsx';

export default function VisualSearchPage(props) {
  return <VisualSearchC {...props} />;
}
