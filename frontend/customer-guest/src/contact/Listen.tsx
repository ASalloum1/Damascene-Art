import { lazy, Suspense } from 'react';
import type { Heard } from './support';

const LiveAll = lazy(() => import('./Live').then((live) => ({ default: live.LiveAll })));
const LiveOne = lazy(() => import('./Live').then((live) => ({ default: live.LiveOne })));

// Two pieces that show nothing. They hear what the server sends while the page is open, and take the props that
// `useSupport().listening` and `useConversation().listening` give.

type All = { channel: string | null; onChange: (conversation: number) => void; onMissed: () => void; onConnected: (on: boolean) => void };
export function ListenToAll({ channel, ...rest }: All) {
  return channel && <Suspense fallback={null}><LiveAll channel={channel} {...rest} /></Suspense>;
}

type One = { channel: string | null; conversation: number; onMessage: (heard: Heard) => void; onMissed: () => void };
export function ListenToOne({ channel, ...rest }: One) {
  return channel && <Suspense fallback={null}><LiveOne channel={channel} {...rest} /></Suspense>;
}
