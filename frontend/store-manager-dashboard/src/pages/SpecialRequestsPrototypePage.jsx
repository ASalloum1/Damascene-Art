// PROTOTYPE ONLY (#244): unreferenced since round 2. The owner made these requests admin-only
// (11 Dec), so the online manager has no page; kept rather than deleted, delete on request.
// PROTOTYPE ONLY (#244 variants B and C): the «الطلبات الخاصة وطلبات الجملة» page on
// stand-in data for the online manager (the route refuses branch managers, #60), with
// this app's kit and toast. Removed when the owner picks a variant.
import Button from '../components/ui/Button.jsx';
import Badge from '../components/ui/Badge.jsx';
import { useToast } from '../components/ui/toastContext.js';
import SpecialRequestsPage from '../../../shared/specialRequestsPrototype/SpecialRequestsPage.jsx';

const UI = { Button, Badge };

export default function SpecialRequestsPrototypePage() {
  const { showToast } = useToast();
  return <SpecialRequestsPage ui={UI} notify={showToast} />;
}
