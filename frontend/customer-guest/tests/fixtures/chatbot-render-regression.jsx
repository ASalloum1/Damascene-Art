import { Profiler, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChatbotMessageBubble } from '../../src/components/chatbot/ChatbotMessageBubble.jsx';

const olderMessage = {
  id: 'older-message',
  role: 'assistant',
  content: Array.from(
    { length: 60 },
    (_, index) => `تفصيل محفوظ رقم ${index + 1}: https://example.com/product/${index + 1}`,
  ).join('\n'),
  createdAt: 1,
  error: null,
};

window.chatbotBubbleRenderDurations = { older: [], streaming: [] };

function recordOlderRender(_id, _phase, actualDuration) {
  window.chatbotBubbleRenderDurations.older.push(actualDuration);
}

function recordStreamingRender(_id, _phase, actualDuration) {
  window.chatbotBubbleRenderDurations.streaming.push(actualDuration);
}

export function ChatbotRenderRegression() {
  const [partialReply, setPartialReply] = useState('');
  const streamingMessage = {
    id: 'streaming-message',
    role: 'assistant',
    content: partialReply,
    createdAt: 2,
    error: null,
  };

  return (
    <>
      <button type="button" onClick={() => setPartialReply((reply) => `${reply}م`)}>
        Reveal next reply glyph
      </button>
      <Profiler id="older-message" onRender={recordOlderRender}>
        <ChatbotMessageBubble message={olderMessage} />
      </Profiler>
      <Profiler id="streaming-message" onRender={recordStreamingRender}>
        <ChatbotMessageBubble message={streamingMessage} isStreaming />
      </Profiler>
    </>
  );
}

createRoot(document.getElementById('root')).render(<ChatbotRenderRegression />);
