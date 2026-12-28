import { Wifi, WifiOff } from 'lucide-react';
import '../styles/edges.css';
import { useConnection } from './useConnection';
import { usePageWait } from './useWaiting';

/**
 * What the site itself has to say, in one strip under the header: that there is no connection, that it came back, that the
 * next page is on its way. It takes a place of its own and lies over nothing; only the short word about the next page lies
 * over the page that is being left, and lets every press through.
 */
export function SiteSays() {
  const { connected, line } = useConnection(), { line: next } = usePageWait(), says = line ?? next;
  return (
    <div className="eg-says" role="status" data-next={(!line && next) || undefined}>
      {says && <p>{line && (connected ? <Wifi aria-hidden /> : <WifiOff aria-hidden />)} <span>{says}</span></p>}
    </div>
  );
}
