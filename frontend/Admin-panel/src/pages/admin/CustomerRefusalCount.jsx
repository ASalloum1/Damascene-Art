import Desk from '../../../../shared/staff-orders/Desk.jsx';
import { RefusalCount } from '../../../../shared/staff-orders/Refusals.jsx';

// Ported from the approved #272 prototype (d247742b, CustomerCountPrototype.jsx): the pill needs
// the staff desk's tokens. The count comes from the users list row (#303). The users page has no
// desk tabs, query or drafts, so the desk gets empty ones.
const NO_KIT = {};
const NO_QUERY = {};
const NO_DRAFT = { confirming: false };
const keep = () => {};

export default function CustomerRefusalCount({ count }) {
  return (
    <Desk kit={NO_KIT} query={NO_QUERY} change={keep} draftGuard={NO_DRAFT}>
      <RefusalCount count={count} />
    </Desk>
  );
}
