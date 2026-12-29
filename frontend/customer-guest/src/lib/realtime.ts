// The live connection of the signed-in customer (ADR 0015): the conversation page hears an answer when it is sent.
// Its library is large, so it arrives with the first page that listens.
type Live = typeof import('./realtime-connection');
let live: Live | null = null;

export async function connectRealtime(customer: number) {
  live ??= await import('./realtime-connection');
  live.connect(customer);
}
export const disconnectRealtime = () => live?.disconnect();
