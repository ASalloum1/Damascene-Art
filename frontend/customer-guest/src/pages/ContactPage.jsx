import { ArrowLeft, ArrowRight, Bot, ImagePlus, LogIn, MessageSquarePlus, Plus, UserPlus } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useApi } from '../context/apiContext.js';
import { Button } from '../components/Button.jsx';
import { InputField } from '../components/InputField.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { toLatinDigits } from '../utils/locale.js';
import { formatNumber, formatShortStamp } from './contact/format.js';
import { CONTACT_COPY, t } from './contact/contactCopy.js';
import {
  ConnectionPill, ContactFacts, ConversationRow, LinkedTag, ListSkeleton, MessageList, StatusPill,
} from './contact/SupportParts.jsx';
import { TopicPicker } from './contact/TopicPicker.jsx';
import { PhotoChip, PhotoInput, ReplyComposer } from '../../../shared/replyComposer/ReplyComposer.jsx';
import { IMAGE_TYPES } from './contact/photo.js';
import { SupportRealtime } from './contact/SupportRealtime.jsx';
import { useCustomerSupport } from './contact/useCustomerSupport.js';
import './contact/surface.css';
import styles from './ContactPage.module.css';

function VisitorB({ english, onNavigate, onOpenChatbot, productId }) {
  const signIn = () => onNavigate?.('login', null, productId ? { returnTo: { pageId: 'contact', params: { productId } } } : null);
  return (
    <div className={styles.visitor}>
      <section className={styles.visitorMain} aria-labelledby="contact-visitor-title">
        <h2 id="contact-visitor-title" className={styles.visitorTitle}>{t(CONTACT_COPY.visitorTitle, english)}</h2>
        <p className={styles.visitorBody}>{t(CONTACT_COPY.visitorBody, english)}</p>
        <div className={styles.actions}>
          <Button variant="primary" icon={LogIn} onClick={signIn}>{t(CONTACT_COPY.signIn, english)}</Button>
          <Button variant="outline" icon={UserPlus} onClick={() => onNavigate?.('register')}>{t(CONTACT_COPY.register, english)}</Button>
        </div>
      </section>
      <aside className={styles.visitorSide}>
        <section className={styles.assistant} aria-labelledby="contact-assistant-title">
          <Bot size={22} aria-hidden="true" className={styles.assistantIcon} />
          <h3 id="contact-assistant-title" className={styles.sideTitle}>{t(CONTACT_COPY.assistantTitle, english)}</h3>
          <p className={styles.muted}>{t(CONTACT_COPY.assistantBody, english)}</p>
          <Button variant="outline" size="sm" onClick={onOpenChatbot}>{t(CONTACT_COPY.askAssistant, english)}</Button>
        </section>
        <section aria-labelledby="contact-other-ways">
          <h3 id="contact-other-ways" className={styles.sideTitle}>{t(CONTACT_COPY.otherWays, english)}</h3>
          <ContactFacts english={english} onNavigate={onNavigate} />
        </section>
      </aside>
    </div>
  );
}

function NewMessageB({ support, english, onBack }) {
  const { draft, updateDraft, fieldErrors, newImageFile, pickNewImage, isSubmitting, handleSubmitNew, error } = support;
  return (
    <form className={styles.form} onSubmit={handleSubmitNew} noValidate aria-labelledby="contact-new-title">
      <div className={styles.mainHead}>
        {onBack}
        <h2 id="contact-new-title" className={styles.mainTitle}>{t(CONTACT_COPY.newTitle, english)}</h2>
      </div>
      <TopicPicker support={support} english={english} idPrefix="contact-b" />
      <InputField
        label={t(CONTACT_COPY.subject, english)}
        placeholder={t(CONTACT_COPY.subjectPlaceholder, english)}
        value={draft.subject}
        onChange={(event) => updateDraft('subject', event.target.value)}
        error={fieldErrors.subject}
        required
      />
      <InputField
        label={t(CONTACT_COPY.message, english)}
        placeholder={t(CONTACT_COPY.messagePlaceholder, english)}
        textarea
        rows={6}
        value={draft.message}
        onChange={(event) => updateDraft('message', event.target.value)}
        error={fieldErrors.message}
        required
      />
      <InputField
        label={t(CONTACT_COPY.details, english)}
        value={draft.description}
        onChange={(event) => updateDraft('description', event.target.value)}
      />
      <div className={styles.photoField} aria-live="polite" aria-busy={support.loadingPhoto}>
        <span className={styles.fieldLabel}>{t(CONTACT_COPY.photo, english)}</span>
        {newImageFile ? (
          <PhotoChip file={newImageFile} removeLabel={t(CONTACT_COPY.removePhoto, english)} onRemove={() => pickNewImage(null)} />
        ) : (
          <PhotoInput
            onPick={pickNewImage}
            accept={IMAGE_TYPES.join(',')}
            fileLabel={t(CONTACT_COPY.photoFile, english)}
            label={t(CONTACT_COPY.addPhoto, english)}
            className={styles.photoDrop}
            errorId={fieldErrors.image ? 'contact-new-photo-error' : undefined}
          >
            <ImagePlus size={20} aria-hidden="true" />
            <span>
              <strong>{t(CONTACT_COPY.addPhoto, english)}</strong>
              <small>{t(CONTACT_COPY.photoHint, english)}</small>
            </span>
          </PhotoInput>
        )}
        {fieldErrors.image ? <p id="contact-new-photo-error" className={styles.fieldError} role="alert">{fieldErrors.image}</p> : null}
      </div>
      {error ? <p className={styles.formError} role="alert">{error}</p> : null}
      <div className={styles.formFooter}>
        <Button variant="primary" type="submit" loading={isSubmitting} disabled={support.loadingPhoto}>
          {t(isSubmitting ? CONTACT_COPY.sending : CONTACT_COPY.submit, english)}
        </Button>
      </div>
    </form>
  );
}

function ThreadB({ support, english, onBack }) {
  const { activeConversation, messages, loadingThread, success } = support;
  return (
    <section className={styles.thread} aria-labelledby="contact-thread-title">
      <header className={styles.threadHead}>
        <div className={styles.mainHead}>
          {onBack}
          <h2 id="contact-thread-title" className={styles.mainTitle}><bdi>{toLatinDigits(activeConversation.subject)}</bdi></h2>
        </div>
        <div className={styles.threadMeta}>
          <StatusPill status={activeConversation.status} english={english} />
          <LinkedTag record={activeConversation.linked_record} english={english} />
          <span className={styles.muted}>
            {t(CONTACT_COPY.started, english)}: {formatShortStamp(activeConversation.last_message_at, english)}
          </span>
        </div>
      </header>
      {success ? <p className={styles.success} role="status">{success}</p> : null}
      {support.threadError ? (
        <LoadErrorCard
          compact={messages.length > 0} title={t(CONTACT_COPY.threadError, english)}
          description={support.threadError} retryLabel={t(CONTACT_COPY.retry, english)}
          onRetry={() => void support.loadThread(activeConversation.id)}
        />
      ) : null}
      {messages.length || !support.threadError ? (
        <div className={styles.threadBody}>
          <MessageList messages={messages} english={english} loading={loadingThread} />
        </div>
      ) : null}
      <p className={styles.teamNote}>{t(CONTACT_COPY.teamNote, english)}</p>
      <ReplyComposer
        english={english}
        body={support.replyBody}
        onBodyChange={support.setReplyBody}
        image={support.replyImage}
        onPick={support.pickReplyImage}
        sending={support.sendingReply}
        onSend={support.handleSendReply}
        error={support.replyError}
        imageError={support.replyImageError}
        accept={IMAGE_TYPES.join(',')}
        reopenNote={activeConversation.status === 'closed' ? t(CONTACT_COPY.reopenNote, english) : null}
        labels={{
          addPhoto: t(CONTACT_COPY.addPhoto, english),
          photoFile: t(CONTACT_COPY.photoFile, english),
          removePhoto: t(CONTACT_COPY.removePhoto, english),
          replyPlaceholder: t(CONTACT_COPY.replyPlaceholder, english),
          replyLabel: t(CONTACT_COPY.replyLabel, english),
        }}
      />
    </section>
  );
}

export function ContactPage(props) {
  const { session } = useApi();
  const user = session?.user;
  const productId = props.params?.productId;
  return <SupportDesk key={`${user?.id ?? 'guest'}:${productId ?? ''}`} customer={user} productId={productId} {...props} />;
}

function SupportDesk({ customer, onNavigate, onOpenChatbot, productId }) {
  const { preferences: { language: lang, theme } } = useAuthPreferences();
  const english = lang === 'en';
  const dir = english ? 'ltr' : 'rtl';
  const support = useCustomerSupport(customer, english, productId);
  const {
    isLoggedIn, echoReady, conversations, selectedId, viewMode, activeConversation, loadingList, listError,
    totalUnread,
  } = support;
  const threadOpen = viewMode === 'inbox' && Boolean(activeConversation);
  // Phone: the list first, unless there is nothing to list or the customer opened something.
  const mobileView = threadOpen || viewMode === 'new' || (!loadingList && !listError && conversations.length === 0) ? 'main' : 'list';
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const back = conversations.length > 0 || listError ? (
    <button type="button" className={styles.back} onClick={support.showList} aria-label={t(CONTACT_COPY.back, english)}>
      <BackIcon size={18} aria-hidden="true" />
    </button>
  ) : null;

  return (
    <div className={`support-surface ${styles.page}`} data-auth-theme={theme} lang={lang} dir={dir}>
      <SupportRealtime support={support} />
      <div className={styles.inner}>
        <header className={styles.hero}>
          <div className={styles.heroText}>
            <h1 className={styles.title}>{t(CONTACT_COPY.title, english)}</h1>
            <p className={styles.lead}>{t(CONTACT_COPY.lead, english)}</p>
          </div>
          <div className={styles.heroTools}>
            {isLoggedIn && echoReady ? (
              <ConnectionPill english={english} onReconnected={support.triggerAuthoritativeCatchUp} />
            ) : null}
          </div>
        </header>

        {!isLoggedIn ? (
          <VisitorB english={english} onNavigate={onNavigate} onOpenChatbot={onOpenChatbot} productId={productId} />
        ) : (
          <div className={styles.desk} data-mobile-view={mobileView}>
            <aside className={styles.side} aria-labelledby="contact-list-title">
              <div className={styles.sideHead}>
                <h2 id="contact-list-title" className={styles.sideTitle}>
                  {t(CONTACT_COPY.conversations, english)}
                  {totalUnread > 0 ? <span className={`centred-digits ${styles.count}`}>{formatNumber(totalUnread, english)}</span> : null}
                </h2>
                <Button variant="primary" size="sm" icon={Plus} onClick={support.startNew}>
                  {t(CONTACT_COPY.newMessage, english)}
                </Button>
              </div>
              <div className={styles.list}>
                {listError && !loadingList ? (
                  <LoadErrorCard
                    compact title={t(CONTACT_COPY.listError, english)}
                    description={listError} retryLabel={t(CONTACT_COPY.retry, english)}
                    onRetry={() => void support.loadConversations()}
                  />
                ) : null}
                {loadingList && !conversations.length ? (
                  <ListSkeleton english={english} />
                ) : listError && !conversations.length ? null : conversations.length === 0 ? (
                  <div className={styles.emptyList}>
                    <MessageSquarePlus size={22} aria-hidden="true" />
                    <p><strong>{t(CONTACT_COPY.noConversations, english)}</strong></p>
                    <p className={styles.muted}>{t(CONTACT_COPY.noConversationsBody, english)}</p>
                  </div>
                ) : (
                  <ul className={styles.rows}>
                    {conversations.map((conversation) => (
                      <li key={conversation.id}>
                        <ConversationRow
                          conversation={conversation}
                          english={english}
                          active={threadOpen && conversation.id === selectedId}
                          onOpen={support.openConversation}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <section className={styles.otherWays} aria-labelledby="contact-other-ways">
                <h3 id="contact-other-ways" className={styles.smallTitle}>{t(CONTACT_COPY.otherWays, english)}</h3>
                <ContactFacts english={english} onNavigate={onNavigate} />
              </section>
            </aside>

            <div className={styles.main}>
              {threadOpen
                ? <ThreadB key={selectedId} support={support} english={english} onBack={back} />
                : <NewMessageB support={support} english={english} onBack={back} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ContactPage;
