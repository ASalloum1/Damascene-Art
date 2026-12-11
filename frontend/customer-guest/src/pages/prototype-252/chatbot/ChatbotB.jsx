// PROTOTYPE ONLY (#252), assistant variant B «لوحة جانبية»: a full-height panel docked to
// the page's inline end on desktop, the page still usable beside it; a bottom sheet with a
// handle on phones. The greeting sits in the conversation and the starter questions above
// the message box. Real wiring: useChatScreen (useChatbot) and the current message list
// and composer.
import { useCallback } from 'react';
import { MessageCircleMore, SquarePen, X } from 'lucide-react';
import { ChatbotMessageList } from '../../../components/chatbot/ChatbotMessageList.jsx';
import { ChatbotComposer } from '../../../components/chatbot/ChatbotComposer.jsx';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useChatScreen } from './useChatScreen.js';
import { useChatPanel, useMediaBelow } from './useChatPanel.js';
import { ChatNotices } from './ChatParts.jsx';
import './chatTheme.css';
import styles from './ChatbotB.module.css';

export default function ChatbotB({ open, onClose, forcedStateAllowed = true }) {
  const screen = useChatScreen({ forcedStateAllowed });
  const { english, theme, copy, extra, forcedState, messages, banner, isAwaitingResponse } = screen;
  const phone = useMediaBelow(768);
  const panelRef = useChatPanel({ open, onClose, modal: phone });
  const { sendMessage, stop, clearChat } = screen;
  const send = useCallback(() => sendMessage?.(), [sendMessage]);
  const ask = useCallback((text) => sendMessage?.(text), [sendMessage]);

  if (!open) return null;
  const hasMessages = messages.length > 0;
  const presence = banner === 'service_down' ? extra.downStatus : banner === 'offline' ? extra.offlineStatus : extra.online;

  return (
    <>
      {phone ? <div className={styles.backdrop} onClick={onClose} aria-hidden="true" /> : null}
      <section
        id="chatbot-drawer"
        ref={panelRef}
        className={`chat-theme ${styles.panel}`}
        role="dialog"
        aria-modal={phone ? 'true' : undefined}
        aria-label={copy.dialogLabel}
        lang={english ? 'en' : 'ar'}
        dir={english ? 'ltr' : 'rtl'}
        data-auth-theme={theme}
      >
        {phone ? <span className={styles.handle} aria-hidden="true" /> : null}
        <header className={styles.header}>
          <span className={styles.mark} aria-hidden="true"><MessageCircleMore size={22} /></span>
          <div className={styles.headText}>
            <h2 className={styles.title}>{copy.title}</h2>
            <p className={`${styles.presence} ${banner ? styles.presenceOff : ''}`}>{presence}</p>
          </div>
          {hasMessages ? (
            <button type="button" className={styles.iconButton} onClick={clearChat} aria-label={extra.newChat} title={extra.newChat}>
              <SquarePen size={18} aria-hidden="true" />
            </button>
          ) : null}
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label={copy.close}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {forcedState ? <div className={styles.ribbon}><ForcedStateRibbon state={forcedState} english={english} /></div> : null}

        <div className={styles.body}>
          {hasMessages ? (
            <ChatbotMessageList
              messages={messages}
              isAwaitingResponse={isAwaitingResponse}
              streamingMessageId={screen.streamingMessageId}
              onRetry={screen.retryLast}
              copy={copy}
            />
          ) : (
            <div className={styles.welcome}>
              <span className={styles.welcomeMark} aria-hidden="true"><MessageCircleMore size={30} /></span>
              <h3 className={styles.greeting}>{extra.greeting}</h3>
              <p className={styles.intro}>{extra.intro}</p>
            </div>
          )}
        </div>

        <ChatNotices screen={screen} />
        {!hasMessages ? (
          <div className={styles.starters}>
            <p className={styles.startersLabel}>{extra.suggestionsLabel}</p>
            <div className={styles.chips}>
              {extra.suggestions.map((text) => (
                <button key={text} type="button" className={styles.chip} onClick={() => ask(text)} disabled={banner === 'offline'}>
                  {text}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <ChatbotComposer
          value={screen.inputDraft}
          onChange={screen.setInputDraft}
          onSend={send}
          onStop={stop}
          isAwaitingResponse={isAwaitingResponse}
          isOffline={screen.isOffline}
          maxLength={500}
          copy={copy}
        />
      </section>
    </>
  );
}
