/**
 * ChatbotMessageList — scrollable conversation log.
 *
 * Props:
 *   messages: ChatMessage[]
 *   isAwaitingResponse: boolean
 *   streamingMessageId?: string   — id of the assistant placeholder bubble currently streaming
 *   onResend?: (id) => void       — resends a not-sent message (useChatbot.resendMessage)
 *   (errored messages are skipped; the drawer's toast only informs, the message resends)
 *
 * Behaviour:
 *   - Auto-scrolls to the bottom whenever the message count changes UNLESS the user
 *     has manually scrolled up (more than 80px above the bottom). The "near bottom"
 *     state is tracked via a ref and refreshed on every scroll.
 *   - Renders ChatbotTypingIndicator at the end when isAwaitingResponse is true and
 *     no streamingMessageId has been set yet (i.e. request is in-flight but no
 *     tokens have arrived).
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ChatbotMessageBubble } from './ChatbotMessageBubble.jsx';
import { Timer } from 'lucide-react';
import { ChatbotTypingIndicator } from './ChatbotTypingIndicator.jsx';
import { useSlowFlag } from '../../pages/prototype-252/shared/useSlowFlag.js';
import styles from './ChatbotMessageList.module.css';

const NEAR_BOTTOM_THRESHOLD = 80;
const CHAT_SLOW_MS = 10_000;

export function ChatbotMessageList({
  messages = [],
  isAwaitingResponse = false,
  streamingMessageId,
  onResend,
  copy,
}) {
  // #252: a failed reply is a toast (ChatbotDrawer), not a bubble. Skip errored messages and
  // mark the user message each one answered as not sent; pressing it resends it (round 3).
  const { shown, notSentIds } = useMemo(() => {
    const visible = [];
    const marked = new Set();
    messages.forEach((msg, index) => {
      if (!msg?.error) {
        // The reply placeholder stays hidden until text streams in: the typing dots stand for
        // it (a slow reply, #252 round 3, used to show an empty bubble above them).
        const waiting = msg.role === 'assistant' && !msg.content && msg.id !== streamingMessageId;
        if (!waiting) visible.push(msg);
        return;
      }
      const asked = messages[index - 1];
      if (asked?.role === 'user') marked.add(asked.id);
    });
    return { shown: visible, notSentIds: marked };
  }, [messages, streamingMessageId]);
  const showTyping = isAwaitingResponse && !streamingMessageId;
  // #252 round 3 (owner, Q73): after 10 s without a reply, say it is taking longer than usual,
  // as visual search does at 6 s and the scene editor at 30 s.
  const slow = useSlowFlag(showTyping, CHAT_SLOW_MS);
  const scrollRef = useRef(null);
  const nearBottomRef = useRef(true);

  // Track whether the user is currently near the bottom of the scroll container.
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - (el.scrollTop + el.clientHeight);
    nearBottomRef.current = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD;
  };

  // After paint, if the user was near the bottom, follow the new content.
  // useLayoutEffect avoids a visible jump.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, isAwaitingResponse, streamingMessageId, slow]);

  // Also follow content updates while a single message is streaming (length grows).
  // We watch the streaming message's content length implicitly via messages reference.
  useEffect(() => {
    if (!streamingMessageId) return;
    const el = scrollRef.current;
    if (!el || !nearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  });


  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      className={styles.list}
      aria-live="polite"
      aria-relevant="additions"
    >
      <div className={styles.inner}>
        {shown.map((msg) => (
          <ChatbotMessageBubble
            key={msg.id}
            message={msg}
            isStreaming={streamingMessageId === msg.id}
            notSent={notSentIds.has(msg.id)}
            onResend={onResend}
            resendDisabled={isAwaitingResponse}
            copy={copy}
          />
        ))}
        {showTyping ? <ChatbotTypingIndicator copy={copy} /> : null}
        {slow ? (
          <p className={styles.slow} role="status">
            <Timer size={15} strokeWidth={2} aria-hidden="true" />
            {copy.slow}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export default ChatbotMessageList;
