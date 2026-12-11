// PROTOTYPE ONLY (#252): the assistant's wiring for variants B and C: the same useChatbot
// hook as the current drawer (variant A), plus the slow-reply notice and the owner's forced
// ?state= views. Only the forced views use a stand-in transcript, marked by ForcedStateRibbon.
import { useAuthPreferences } from '../../../../../shared/authPreferencesContext.js';
import { useChatbot } from '../../../hooks/useChatbot.js';
import { getChatbotCopy } from '../../../components/chatbot/chatbotCopy.js';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { useSlowFlag } from '../shared/useSlowFlag.js';
import { getChatbot252Copy } from './chatbot252Copy.js';

const CHAT_STATES = ['loading', 'slow', 'error', 'unavailable', 'limit'];
// Most replies start within a few seconds; past this the panel says the reply is slow.
const SLOW_REPLY_MS = 10000;

function forcedView(state, extra, copy) {
  const question = { id: 'proto-q', role: 'user', content: extra.sampleQuestion, createdAt: 0 };
  const failed = (kind) => ({ id: `proto-e-${kind}`, role: 'assistant', content: '', error: { kind, message: copy.errors[kind] } });
  switch (state) {
    case 'loading':
      return { messages: [question], status: 'sending', slow: false };
    case 'slow':
      return { messages: [question], status: 'sending', slow: true };
    case 'error':
      return { messages: [question, failed('server')], status: 'error', slow: false };
    case 'unavailable':
      return { messages: [question, failed('server')], status: 'service_down', slow: false };
    case 'limit':
      return { messages: [question, failed('rate_limited')], status: 'error', slow: false };
    default:
      return null;
  }
}

export function useChatScreen({ forcedStateAllowed }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const copy = getChatbotCopy(english);
  const extra = getChatbot252Copy(english);
  const forcedState = usePrototypeState(CHAT_STATES, { readUrl: forcedStateAllowed });
  const live = useChatbot();
  const liveSlow = useSlowFlag(live.status === 'sending', SLOW_REPLY_MS);
  const forced = forcedState ? forcedView(forcedState, extra, copy) : null;

  const messages = forced ? forced.messages : live.messages;
  const status = forced ? forced.status : live.status;
  let streamingMessageId;
  if (status === 'streaming') {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === 'assistant') {
        streamingMessageId = messages[index].id;
        break;
      }
    }
  }
  const last = messages[messages.length - 1];
  const limited = last?.error?.kind === 'rate_limited';
  let banner = null;
  if (status === 'service_down') banner = 'service_down';
  else if (live.isOffline || status === 'offline') banner = 'offline';

  return {
    english,
    theme: preferences.theme,
    copy,
    extra,
    forcedState,
    messages,
    status,
    slow: forced ? forced.slow : liveSlow,
    limited,
    banner,
    isAwaitingResponse: status === 'sending' || status === 'streaming',
    streamingMessageId,
    inputDraft: live.inputDraft,
    isOffline: live.isOffline,
    setInputDraft: live.setInputDraft,
    sendMessage: live.sendMessage,
    stop: live.stop,
    retryLast: live.retryLast,
    clearChat: live.clearChat,
  };
}
