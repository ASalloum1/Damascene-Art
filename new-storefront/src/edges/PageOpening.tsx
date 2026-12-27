import { choice } from '../header/choice';
import { LidStill } from '../header/Lid';
import { RowStill } from '../header/Row';
import { SealStill } from '../header/Seal';
import { ShelfStill } from '../header/Shelf';
import { useDark } from '../lib/theme';
import '../styles/edges.css';
import { useWaiting } from './useWaiting';

/** The name of the shop, where the header has it, so that nothing jumps when the page arrives. */
export function Brand() {
  const Still = STILL[choice];
  return <Still />;
}
const STILL = { a: SealStill, b: LidStill, c: ShelfStill, e: RowStill, now: TodayStill };
function TodayStill() {
  const kind = useDark() ? 'dark' : 'plain';
  return <header className="top"><a className="brand" href="/" aria-label="Damascene Art"><img src={`/logo/${kind}-48@1x.png`} srcSet={[1, 2, 3].map((x) => `/logo/${kind}-48@${x}x.png ${x}x`).join(', ')} width={53} height={53} alt="" /><span lang="en" dir="ltr" translate="no">Damascene Art</span></a></header>;
}

/** Words that are carved in the wall while the page is on its way: the ink runs through them. */
export const Opening = ({ children }: { children: string }) => <span className="eg-ink">{children}</span>;

/** The first visit, until the files of the page are here. */
export function PageOpening() {
  const { line, long } = useWaiting(true);
  return <><Brand /><div className="eg-open" role="status" data-long={long || undefined}>{line && <p><Opening>{line}</Opening></p>}</div></>;
}
