import Desk from '../../../../shared/staff-orders/Desk.jsx';
import { RefusalCount } from '../../../../shared/staff-orders/Refusals.jsx';

export default function CustomerCountPrototype({ email, query, change }) {
  return (
    <Desk kit={{}} query={query} change={change} choices={['B', 'D', 'F', 'G', 'H']}>
      <RefusalCount email={email} />
    </Desk>
  );
}
