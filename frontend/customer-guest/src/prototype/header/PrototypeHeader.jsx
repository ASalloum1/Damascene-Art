// PROTOTYPE ONLY (#250 round 2). Renders the store header `?header=` chooses (A, the
// current Navbar, by default) with Navbar's props plus the signed-in `user`. On pages
// without their own variants it also shows the switcher, with the header control only.
// Production builds always render Navbar.
import { Navbar } from '../../components/Navbar.jsx';
import { PrototypeSwitcher } from '../PrototypeSwitcher.jsx';
import { usePageSwitcherMounted, usePrototypeVariant } from '../prototypeParams.js';
import { HEADER_KEYS } from './headerCopy.js';
import { HeaderB } from './HeaderB.jsx';
import { HeaderC } from './HeaderC.jsx';
import { HeaderD } from './HeaderD.jsx';

const HEADERS = { B: HeaderB, C: HeaderC, D: HeaderD };

function DevHeader({ user, ...navbarProps }) {
  const variant = usePrototypeVariant('header', HEADER_KEYS, 'header');
  const pageSwitcher = usePageSwitcherMounted();
  const Header = HEADERS[variant];
  return (
    <>
      {Header ? <Header {...navbarProps} user={user} /> : <Navbar {...navbarProps} />}
      {pageSwitcher ? null : <PrototypeSwitcher />}
    </>
  );
}

export function PrototypeHeader({ user, ...navbarProps }) {
  if (!import.meta.env.DEV) return <Navbar {...navbarProps} />;
  return <DevHeader user={user} {...navbarProps} />;
}
