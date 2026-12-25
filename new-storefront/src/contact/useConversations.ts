import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { support, type Conversation } from './support';

type State = { items: Conversation[] | null; unread: number; failed: boolean; error?: unknown };
const time = (conversation: Conversation) => Date.parse(conversation.last_message_at ?? '') || 0;
const newestFirst = (items: Conversation[]) => items.sort((a, b) => time(b) - time(a) || b.id - a.id);

/**
 * The customer's conversations. `again` asks the server for them once more, and an answer still on its way is dropped.
 * What a write returned goes in at once (`put`, `read`); call `again` after it, so that an older answer cannot undo it.
 * After a failure, what is here stays.
 */
export function useConversations(onFirst: (items: Conversation[] | null) => void) {
  const [state, setState] = useState<State>({ items: null, unread: 0, failed: false });
  const [turn, setTurn] = useState(0);
  const first = useEffectEvent(onFirst);
  useEffect(() => {
    const leaving = new AbortController();
    support.list(leaving.signal).then(({ conversations, total_unread_count: unread }) => {
      if (leaving.signal.aborted) return;
      setState({ items: conversations, unread: Number(unread) || 0, failed: false });
      first(conversations);
    }, (error: unknown) => {
      if (leaving.signal.aborted) return;
      setState((now) => ({ ...now, failed: true, error }));
      first(null);
    });
    return () => leaving.abort();
  }, [turn]);

  const again = useCallback(() => setTurn((now) => now + 1), []);
  const retry = useCallback(() => { setState((now) => ({ ...now, failed: false, error: undefined })); again(); }, [again]);
  const put = useCallback((conversation: Conversation) => setState((now) => ({ ...now, items: newestFirst([conversation, ...(now.items ?? []).filter(({ id }) => id !== conversation.id)]) })), []);
  const read = useCallback((id: number, unread: number) => setState((now) => ({ ...now, unread, items: now.items && now.items.map((one) => (one.id === id ? { ...one, unread_count: 0 } : one)) })), []);
  return { ...state, again, retry, put, read };
}
