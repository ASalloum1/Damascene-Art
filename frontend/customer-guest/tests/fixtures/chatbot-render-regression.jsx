import { Profiler, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Answer } from '../../src/assistant/Said.tsx';

const older = Array.from({ length: 60 }, (_, index) => `تفصيل محفوظ رقم ${index + 1}: https://example.com/product/${index + 1}`).join('\n');

window.chatbotAnswerRenderDurations = { older: [], streaming: [] };

function recordOlderRender(_id, _phase, actualDuration) {
  window.chatbotAnswerRenderDurations.older.push(actualDuration);
}

function recordStreamingRender(_id, _phase, actualDuration) {
  window.chatbotAnswerRenderDurations.streaming.push(actualDuration);
}

export function ChatbotRenderRegression() {
  const [partialReply, setPartialReply] = useState('');

  return (
    <>
      <button type="button" onClick={() => setPartialReply((reply) => `${reply}م`)}>
        Reveal next reply glyph
      </button>
      <Profiler id="older-answer" onRender={recordOlderRender}>
        <Answer>{older}</Answer>
      </Profiler>
      <Profiler id="streaming-answer" onRender={recordStreamingRender}>
        <Answer>{partialReply}</Answer>
      </Profiler>
    </>
  );
}

createRoot(document.getElementById('root')).render(<ChatbotRenderRegression />);
