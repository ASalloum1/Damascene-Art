import { useCallback } from 'react';
import { mine, put, reload, useLoad } from '../lib/load';
import { support, type Conversation, type List } from './support';

const NAME = 'support-conversations';
const time = (conversation: Conversation) => Date.parse(conversation.last_message_at ?? '') || 0;
const newestFirst = (all: Conversation[]) => all.sort((a, b) => time(b) - time(a) || b.id - a.id);
const change = (how: (list: List) => List) => { const key = mine(NAME); if (key) put<List>(key, how); };

/**
 * The customer's conversations, the last active first. What a write returned goes in at once (`keep`, `read`); call `again`
 * after it, so that an older answer cannot undo it. After a failure, what is here stays.
 */
export function useConversations() {
  const { data, failed, error, retry } = useLoad(mine(NAME), () => support.list(), 0);
  const again = useCallback(() => { const key = mine(NAME); if (key) void reload(key); }, []);
  const keep = useCallback((one: Conversation) => change((list) => ({ ...list, conversations: newestFirst([one, ...list.conversations.filter(({ id }) => id !== one.id)]) })), []);
  const read = useCallback((id: number, unread: number) => change((list) => ({ total_unread_count: unread, conversations: list.conversations.map((one) => (one.id === id ? { ...one, unread_count: 0 } : one)) })), []);
  return { all: data?.conversations ?? null, unread: Number(data?.total_unread_count) || 0, failed, error, again, retry, keep, read };
}
