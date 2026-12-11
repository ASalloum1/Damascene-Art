// PROTOTYPE ONLY (#251) «تواصل معنا» variant C, "chat workspace": one framed app with
// three panes. The conversations rail, the conversation itself (or a guided start that
// reads like the first exchange of a chat), and a details pane with the conversation's
// status and record and the other ways to reach us. On the phone the rail and the
// conversation take turns; the details fold under the conversation header.
import { useState } from 'react';
import {
  ArrowLeft, ArrowRight, Bot, ChevronDown, ImagePlus, Info, LogIn, MessageSquarePlus, PenSquare, Send, UserPlus,
} from 'lucide-react';
import { AuthPreferenceControls } from '../../../../../shared/AuthPreferences.jsx';
import { Button } from '../../../components/Button.jsx';
import { formatShortStamp, usePrototypeLanguage } from '../format.js';
import { CONTACT_COPY, linkedLabel, t } from './contactCopy.js';
import {
  ConnectionPill, ContactFacts, ConversationRow, LinkedTag, ListError, ListSkeleton, MessageList,
  PhotoChip, PhotoInput, ReplyComposer, StatusPill,
} from './SupportParts.jsx';
import { SupportRealtime } from './SupportRealtime.jsx';
import { TopicPicker } from './TopicPicker.jsx';
import { useCustomerSupport } from './useCustomerSupport.js';
import '../surface.css';
import styles from './ContactC.module.css';

function TeamBubble({ english, children }) {
  return (
    <div className={styles.teamBubble}>
      <p className={styles.teamName}>{t(CONTACT_COPY.supportTeam, english)}</p>
      <div className={styles.teamBody}>{children}</div>
    </div>
  );
}

function VisitorCenter({ english, onNavigate, onOpenChatbot }) {
  return (
    <div className={styles.startScroll}>
      <div className={styles.start}>
        <TeamBubble english={english}>
          <h2 className={styles.bubbleTitle}>{t(CONTACT_COPY.visitorTitle, english)}</h2>
          <p>{t(CONTACT_COPY.visitorBody, english)}</p>
          <div className={styles.bubbleActions}>
            <Button variant="primary" size="sm" icon={LogIn} onClick={() => onNavigate?.('login')}>{t(CONTACT_COPY.signIn, english)}</Button>
            <Button variant="outline" size="sm" icon={UserPlus} className="support-outline" onClick={() => onNavigate?.('register')}>{t(CONTACT_COPY.register, english)}</Button>
          </div>
        </TeamBubble>
        <TeamBubble english={english}>
          <h3 className={styles.bubbleTitle}>{t(CONTACT_COPY.assistantTitle, english)}</h3>
          <p>{t(CONTACT_COPY.assistantBody, english)}</p>
          <div className={styles.bubbleActions}>
            <Button variant="outline" size="sm" icon={Bot} className="support-outline" onClick={onOpenChatbot}>{t(CONTACT_COPY.askAssistant, english)}</Button>
          </div>
        </TeamBubble>
      </div>
    </div>
  );
}

function NewConversationC({ support, english }) {
  const { draft, updateDraft, fieldErrors, newImageFile, pickNewImage, isSubmitting, handleSubmitNew, error } = support;
  return (
    <form className={styles.newForm} onSubmit={handleSubmitNew} noValidate aria-label={t(CONTACT_COPY.newTitle, english)}>
      <div className={styles.startScroll}>
        <div className={styles.start}>
          <TeamBubble english={english}>
            <p>{t(CONTACT_COPY.noConversationsBody, english)}</p>
          </TeamBubble>
          <div className={styles.step}>
            <TopicPicker support={support} english={english} look="tiles" idPrefix="contact-c" />
          </div>
          <div className={styles.step}>
            <label htmlFor="contact-c-subject" className={styles.stepLabel}>{t(CONTACT_COPY.subject, english)}</label>
            <input
              id="contact-c-subject"
              className={styles.subjectInput}
              value={draft.subject}
              onChange={(event) => updateDraft('subject', event.target.value)}
              placeholder={t(CONTACT_COPY.subjectPlaceholder, english)}
              aria-invalid={fieldErrors.subject ? 'true' : undefined}
              aria-describedby={fieldErrors.subject ? 'contact-c-subject-error' : undefined}
              dir="auto"
              required
            />
            {fieldErrors.subject ? <span id="contact-c-subject-error" className={styles.fieldError}>{fieldErrors.subject}</span> : null}
          </div>
        </div>
      </div>

      <div className={styles.dock}>
        {error ? <p className={styles.dockError} role="alert">{error}</p> : null}
        {fieldErrors.image ? <p className={styles.dockError} role="alert">{fieldErrors.image}</p> : null}
        {newImageFile ? <PhotoChip file={newImageFile} english={english} onRemove={() => pickNewImage(null)} /> : null}
        <div className={styles.dockRow} data-invalid={fieldErrors.message ? 'true' : 'false'}>
          <PhotoInput onPick={pickNewImage} fileLabel={t(CONTACT_COPY.photoFile, english)} label={`${t(CONTACT_COPY.addPhoto, english)}: ${t(CONTACT_COPY.photoHint, english)}`} className={styles.dockIcon}>
            <ImagePlus size={20} aria-hidden="true" />
          </PhotoInput>
          <textarea
            className={styles.dockInput}
            rows={2}
            value={draft.message}
            onChange={(event) => updateDraft('message', event.target.value)}
            placeholder={t(CONTACT_COPY.messagePlaceholder, english)}
            aria-label={t(CONTACT_COPY.message, english)}
            aria-invalid={fieldErrors.message ? 'true' : undefined}
            dir="auto"
          />
          <button type="submit" className={styles.dockSend} disabled={isSubmitting} aria-label={t(isSubmitting ? CONTACT_COPY.sending : CONTACT_COPY.send, english)}>
            <Send size={16} aria-hidden="true" className={styles.sendIcon} />
            <span>{t(isSubmitting ? CONTACT_COPY.sending : CONTACT_COPY.send, english)}</span>
          </button>
        </div>
        <p className={styles.dockHint}>{t(CONTACT_COPY.photoHint, english)}</p>
      </div>
    </form>
  );
}

function DetailsPane({ support, english }) {
  const conversation = support.viewMode === 'inbox' ? support.activeConversation : null;
  return (
    <div className={styles.detailsInner}>
      {conversation ? (
        <section aria-labelledby="contact-c-details">
          <h2 id="contact-c-details" className={styles.paneTitle}>{t(CONTACT_COPY.detailsTitle, english)}</h2>
          <dl className={styles.dl}>
            <div>
              <dt>{t(CONTACT_COPY.status, english)}</dt>
              <dd><StatusPill status={conversation.status} english={english} /></dd>
            </div>
            <div>
              <dt>{t(CONTACT_COPY.about, english)}</dt>
              <dd><bdi>{linkedLabel(conversation.linked_record, english) ?? t(CONTACT_COPY.general, english)}</bdi></dd>
            </div>
            <div>
              <dt>{t(CONTACT_COPY.started, english)}</dt>
              <dd>{formatShortStamp(conversation.last_message_at, english)}</dd>
            </div>
          </dl>
          <p className={styles.note}>{t(CONTACT_COPY.teamNote, english)}</p>
        </section>
      ) : null}
      <section aria-labelledby="contact-c-ways">
        <h2 id="contact-c-ways" className={styles.paneTitle}>{t(CONTACT_COPY.otherWays, english)}</h2>
        <ContactFacts english={english} />
      </section>
    </div>
  );
}

export default function ContactC({ onNavigate, onOpenChatbot }) {
  const { english, theme, lang, dir } = usePrototypeLanguage();
  const support = useCustomerSupport({ english });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const {
    isLoggedIn, echoReady, conversations, selectedId, viewMode, activeConversation, loadingList, listFailed,
    messages, loadingThread, totalUnread, success,
  } = support;
  const threadOpen = isLoggedIn && viewMode === 'inbox' && Boolean(activeConversation);
  const mobileView = !isLoggedIn || threadOpen || viewMode === 'new' || (!loadingList && !listFailed && conversations.length === 0) ? 'main' : 'list';
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const canGoBack = isLoggedIn && (conversations.length > 0 || listFailed);

  return (
    <div className={`support-surface ${styles.page}`} data-auth-theme={theme} lang={lang} dir={dir}>
      <SupportRealtime support={support} />
      <div className={styles.frame} data-mobile-view={mobileView}>
        <header className={styles.bar}>
          <h1 className={styles.title}>{t(CONTACT_COPY.title, english)}</h1>
          <div className={styles.barTools}>
            {isLoggedIn && echoReady ? (
              <ConnectionPill english={english} onReconnected={support.realtime.triggerAuthoritativeCatchUp} />
            ) : null}
            <AuthPreferenceControls />
          </div>
        </header>

        <aside className={styles.rail} aria-labelledby="contact-c-list">
          <div className={styles.railHead}>
            <h2 id="contact-c-list" className={styles.paneTitle}>
              {t(CONTACT_COPY.conversations, english)}
              {totalUnread > 0 ? <span className={styles.count}>{totalUnread}</span> : null}
            </h2>
            {isLoggedIn ? (
              <button type="button" className={styles.newButton} onClick={support.startNew} aria-label={t(CONTACT_COPY.newMessage, english)} title={t(CONTACT_COPY.newMessage, english)}>
                <PenSquare size={18} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div className={styles.railList}>
            {!isLoggedIn ? (
              <p className={styles.railNote}>{t(CONTACT_COPY.visitorBody, english)}</p>
            ) : loadingList ? (
              <ListSkeleton english={english} rows={4} />
            ) : listFailed ? (
              <ListError english={english} onRetry={support.retryList} />
            ) : conversations.length === 0 ? (
              <div className={styles.railEmpty}>
                <MessageSquarePlus size={20} aria-hidden="true" />
                <p>{t(CONTACT_COPY.noConversations, english)}</p>
              </div>
            ) : (
              <ul className={styles.rows}>
                {conversations.map((conversation) => (
                  <li key={conversation.id}>
                    <ConversationRow
                      conversation={conversation}
                      english={english}
                      compact
                      active={threadOpen && conversation.id === selectedId}
                      onOpen={(id) => {
                        setDetailsOpen(false);
                        support.openConversation(id);
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
            {/* Phone only: the details pane is a panel there, so the list carries the other ways too. */}
            <section className={styles.railFacts} aria-labelledby="contact-c-rail-ways">
              <h2 id="contact-c-rail-ways" className={styles.paneTitle}>{t(CONTACT_COPY.otherWays, english)}</h2>
              <ContactFacts english={english} />
            </section>
          </div>
        </aside>

        <section className={styles.center} aria-label={threadOpen ? activeConversation.subject : t(CONTACT_COPY.newTitle, english)}>
          <header className={styles.centerHead}>
            {canGoBack ? (
              <button type="button" className={styles.back} onClick={support.showList} aria-label={t(CONTACT_COPY.back, english)}>
                <BackIcon size={18} aria-hidden="true" />
              </button>
            ) : null}
            <div className={styles.centerTitleWrap}>
              <h2 className={styles.centerTitle} dir="auto">
                {threadOpen ? activeConversation.subject : t(isLoggedIn ? CONTACT_COPY.newTitle : CONTACT_COPY.supportTeam, english)}
              </h2>
              {threadOpen ? (
                <span className={styles.centerMeta}>
                  <StatusPill status={activeConversation.status} english={english} />
                  <LinkedTag record={activeConversation.linked_record} english={english} />
                </span>
              ) : null}
            </div>
            <button
              type="button"
              className={styles.infoButton}
              onClick={() => setDetailsOpen((open) => !open)}
              aria-expanded={detailsOpen}
              aria-controls="contact-c-details-pane"
              aria-label={t(CONTACT_COPY.detailsTitle, english)}
            >
              <Info size={18} aria-hidden="true" />
              <ChevronDown size={14} aria-hidden="true" className={styles.infoChevron} />
            </button>
          </header>

          {!isLoggedIn ? (
            <VisitorCenter english={english} onNavigate={onNavigate} onOpenChatbot={onOpenChatbot} />
          ) : threadOpen ? (
            <>
              <div className={styles.threadScroll}>
                {success ? <p className={styles.success} role="status">{success}</p> : null}
                {support.error ? <p className={styles.threadError} role="alert">{support.error}</p> : null}
                <MessageList messages={messages} english={english} loading={loadingThread} />
              </div>
              <div className={styles.dock}>
                <ReplyComposer support={support} english={english} />
              </div>
            </>
          ) : (
            <NewConversationC support={support} english={english} />
          )}
        </section>

        <aside id="contact-c-details-pane" className={styles.details} data-open={detailsOpen ? 'true' : 'false'}>
          <DetailsPane support={support} english={english} />
        </aside>
      </div>
    </div>
  );
}
