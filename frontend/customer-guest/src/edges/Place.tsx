import type { ReactNode, Ref } from 'react';
import '../styles/edges.css';

/** An empty niche in the wall, under an arch of light and dark stones as in the houses of Damascus. What should have stood here is missing, so the words stand in its place. It needs no picture: it is here without a connection too. */
export function Place({ title, head, children }: { title: string; head?: Ref<HTMLHeadingElement>; children?: ReactNode }) {
  return <div className="eg-place"><div className="eg-arch"><div className="eg-niche"><h1 ref={head} tabIndex={-1}>{title}</h1>{children}</div></div></div>;
}
