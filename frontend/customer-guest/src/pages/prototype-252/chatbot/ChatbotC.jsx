// PROTOTYPE ONLY (#252), assistant variant C «مساحة المحادثة»: a wide conversation window
// over a dimmed page, with a rail of popular topics beside the conversation (a row of topic
// chips on phones, where the window fills the screen). A topic sends its question. Real
// wiring: useChatScreen (useChatbot) and the current message list and composer.
import { useCallback } from 'react';
import { Gift, MessageCircleMore, RotateCcw, Ruler, SquarePen, Truck, Gem, X } from 'lucide-react';
import { ChatbotMessageList } from '../../../components/chatbot/ChatbotMessageList.jsx';
import { ChatbotComposer } from '../../../components/chatbot/ChatbotComposer.jsx';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useChatScreen } from './useChatScreen.js';
import { useChatPanel, useMediaBelow } from './useChatPanel.js';
import { ChatNotices } from './ChatParts.jsx';
import './chatTheme.css';
import styles from './ChatbotC.module.css';

const TOPIC_ICONS = { gift: Gift, truck: Truck, sparkles: Gem, ruler: Ruler, rotate: RotateCcw };

export default function ChatbotC({ open, onClose, onNavigate, forcedStateAllowed = true }) {
  const screen = useChatScreen({ forcedStateAllowed });
  const { english, theme, copy, extra, forcedState, messages, banner, isAwaitingResponse, sendMessage, stop, clearChat } = screen;
  const phone = useMediaBelow(768);
  const panelRef = useChatPanel({ open, onClose, modal: true });
  const send = useCallback(() => sendMessage?.(), [sendMessage]);
  const ask = useCallback((text) => sendMessage?.(text), [sendMessage]);
  const contact = useCallback(() => {
    onClose?.();
    onNavigate?.('contact');
  }, [onClose, onNavigate]);

  if (!open) return null;
  const hasMessages = messages.length > 0;
  const presence = banner === 'service_down' ? extra.downStatus : banner === 'offline' ? extra.offlineStatus : extra.online;
  const topicsDisabled = isAwaitingResponse || banner === 'offline';

  const topics = (
    <ul className={styles.topics}>
      {extra.topics.map(([icon, title, question]) => {
        const Icon = TOPIC_ICONS[icon];
        return (
          <li key={title}>
            <button type="button" className={styles.topic} onClick={() => ask(question)} disabled={topicsDisabled}>
              <Icon size={18} aria-hidden="true" />
              <span>{title}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <div className={styles.scrim} onClick={onClose} aria-hidden="true" />
      <section
        id="chatbot-drawer"
        ref={panelRef}
        className={`chat-theme ${styles.window}`}
        role="dialog"
        aria-modal="true"
        aria-label={copy.dialogLabel}
        lang={english ? 'en' : 'ar'}
        dir={english ? 'ltr' : 'rtl'}
        data-auth-theme={theme}
      >
        <aside className={styles.rail} aria-label={extra.topicsLabel}>
          <div className={styles.brand}>
            <span className={styles.mark} aria-hidden="true"><MessageCircleMore size={22} /></span>
            <div>
              <h2 className={styles.title}>{copy.title}</h2>
              <p className={`${styles.presence} ${banner ? styles.presenceOff : ''}`}>{presence}</p>
            </div>
          </div>
          {phone ? null : (
            <>
              <p className={styles.railLabel}>{extra.topicsLabel}</p>
              {topics}
              <div className={styles.note}>
                <p>{extra.note}</p>
                <button type="button" className={styles.noteLink} onClick={contact}>{extra.contact}</button>
              </div>
            </>
          )}
        </aside>

        <div className={styles.main}>
          <header className={styles.mainHead}>
            {phone ? (
              <span className={styles.phoneTitle}>
                <span className={styles.mark} aria-hidden="true"><MessageCircleMore size={18} /></span>
                <span>
                  <strong>{copy.title}</strong>
                  <span className={`${styles.presence} ${banner ? styles.presenceOff : ''}`}>{presence}</span>
                </span>
              </span>
            ) : (
              <span className={styles.mainTitle}>{hasMessages ? extra.conversation : extra.greeting}</span>
            )}
            <span className={styles.headActions}>
              {hasMessages ? (
                <button type="button" className={styles.iconButton} onClick={clearChat} aria-label={extra.newChat} title={extra.newChat}>
                  <SquarePen size={18} aria-hidden="true" />
                </button>
              ) : null}
              <button type="button" className={styles.iconButton} onClick={onClose} aria-label={copy.close}>
                <X size={20} aria-hidden="true" />
              </button>
            </span>
          </header>
          {forcedState ? <div className={styles.ribbon}><ForcedStateRibbon state={forcedState} english={english} /></div> : null}
          {phone ? <div className={styles.topicRow}>{topics}</div> : null}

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
                {phone ? <h3 className={styles.greeting}>{extra.greeting}</h3> : null}
                <p className={styles.intro}>{extra.intro}</p>
                <p className={styles.introHint}>{extra.pickTopic}</p>
              </div>
            )}
          </div>

          <ChatNotices screen={screen} />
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
        </div>
      </section>
    </>
  );
}
