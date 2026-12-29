import { RowStill } from '../header/Row';
import '../styles/edges.css';
import { useWaiting } from './useWaiting';

/** Words that are carved in the wall while the page is on its way: the ink runs through them. */
export const Opening = ({ children }: { children: string }) => <span className="eg-ink">{children}</span>;

/** The first visit, until the files of the page are here. */
export function PageOpening() {
  const { line, long } = useWaiting(true);
  return <><RowStill /><div className="eg-open" role="status" data-long={long || undefined}>{line && <p><Opening>{line}</Opening></p>}</div></>;
}
