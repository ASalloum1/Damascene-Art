import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { support, together, type Conversation, type Message } from './support';

type Options = {
  id: number;
  /** Moves on to ask again: the tab came back, the connection was lost, or the server said that the conversation changed. */
  turn: number;
  onConversation: (conversation: Conversation) => void;
  onRead: (id: number, unread: number) => void;
};

/** The messages of one conversation. Those that the customer can see are marked as read. */
export function useThread({ id, turn, onConversation, onRead }: Options) {
  const [state, setState] = useState<{ messages: Message[] | null; failed: boolean; error?: unknown }>({ messages: null, failed: false });
  const [asked, setAsked] = useState(0);
  const markRead = useCallback((last: number) => {
    if (document.visibilityState !== 'visible') return; // coming back to the tab asks again, and marks them then
    support.read(id, last).then(({ total_unread_count: unread }) => onRead(id, Number(unread) || 0), (error: unknown) => console.error('Contact.markRead: the messages are still marked as new', { conversation: id, error }));
  }, [id, onRead]);
  const arrived = useEffectEvent((conversation: Conversation, messages: Message[]) => {
    onConversation(conversation);
    if (conversation.unread_count > 0 && messages.length) markRead(messages[messages.length - 1].id);
  });
  useEffect(() => {
    const leaving = new AbortController();
    support.thread(id, leaving.signal).then(({ conversation, messages }) => {
      if (leaving.signal.aborted) return;
      const inOrder = together([], messages);
      // A live message may have arrived while this answer was on its way.
      setState((now) => ({ messages: together(now.messages ?? [], inOrder), failed: false }));
      arrived(conversation, inOrder);
    }, (error: unknown) => { if (!leaving.signal.aborted) setState((now) => ({ ...now, failed: true, error })); });
    return () => leaving.abort();
  }, [id, turn, asked]);

  const add = useCallback((message: Message) => setState((now) => ({ ...now, messages: together(now.messages ?? [], [message]) })), []);
  const retry = () => { setState((now) => ({ ...now, failed: false, error: undefined })); setAsked((now) => now + 1); };
  return { ...state, add, retry, markRead };
}
