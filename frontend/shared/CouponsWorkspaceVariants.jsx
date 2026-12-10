// PROTOTYPE (#96): picks the coupons screen variant from ?variant=.
// A is the screen already built (CouponsWorkspace.jsx).
import CouponsWorkspace from './CouponsWorkspace.jsx';
import CouponsWorkspaceB from './CouponsWorkspaceB.jsx';
import CouponsWorkspaceC from './CouponsWorkspaceC.jsx';
import PrototypeVariantSwitcher from './PrototypeVariantSwitcher.jsx';
import usePrototypeVariant from './usePrototypeVariant.js';

const KEYS = ['A', 'B', 'C'];
const VARIANTS = [
  { key: 'A', name: 'Table and dialog (current)' },
  { key: 'B', name: 'Tickets' },
  { key: 'C', name: 'List and editor' },
];
const SCREENS = { A: CouponsWorkspace, B: CouponsWorkspaceB, C: CouponsWorkspaceC };

export default function CouponsWorkspaceVariants(props) {
  const [variant, setVariant] = usePrototypeVariant(KEYS);
  const Screen = SCREENS[variant];
  return (
    <>
      <Screen key={variant} {...props} />
      <PrototypeVariantSwitcher variants={VARIANTS} current={variant} onChange={setVariant} />
    </>
  );
}
