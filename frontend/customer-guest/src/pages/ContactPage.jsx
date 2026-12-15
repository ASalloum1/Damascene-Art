import { ArrowLeft, ArrowRight, Bot, ImagePlus, LogIn, MessageSquarePlus, Plus, UserPlus } from 'lucide-react';
import { AuthPreferenceControls } from '../../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useApi } from '../context/apiContext.js';
import { Button } from '../components/Button.jsx';
import { InputField } from '../components/InputField.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { toLatinDigits } from '../utils/locale.js';
import { formatNumber, formatShortStamp } from './contact/format.js';
import { CONTACT_COPY, linkedLabel, t } from './contact/contactCopy.js';
import {
  ConnectionPill, ContactFacts, ConversationRow, LinkedTag, ListSkeleton, MessageList, StatusPill,
} from './contact/SupportParts.jsx';
import { PhotoChip, PhotoError, PhotoInput, ReplyComposer } from './contact/ReplyComposer.jsx';
import { SupportRealtime } from './contact/SupportRealtime.jsx';
import { useCustomerSupport } from './contact/useCustomerSupport.js';
import '../components/reviews/reviewsTheme.css';
import styles from './ContactPage.module.css';

function Visitor({ english, onNavigate, onOpenChatbot }) {
  return (
    <div className={styles.visitor}>
      <section className={styles.visitorMain} aria-labelledby="contact-visitor-title">
        <h2 id="contact-visitor-title" className={styles.visitorTitle}>{t(CONTACT_COPY.visitorTitle, english)}</h2>
        <p className={styles.visitorBody}>{t(CONTACT_COPY.visitorBody, english)}</p>
        <div className={styles.actions}>
          <Button variant="primary" icon={LogIn} onClick={() => onNavigate?.('login')}>{t(CONTACT_COPY.signIn, english)}</Button>
          <Button variant="outline" icon={UserPlus} className="reviews-outline" onClick={() => onNavigate?.('register')}>{t(CONTACT_COPY.register, english)}</Button>
        </div>
      </section>
      <aside className={styles.visitorSide}>
        <section className={styles.assistant} aria-labelledby="contact-assistant-title">
          <Bot size={22} aria-hidden="true" className={styles.assistantIcon} />
          <h2 id="contact-assistant-title" className={styles.sideTitle}>{t(CONTACT_COPY.assistantTitle, english)}</h2>
          <p className={styles.muted}>{t(CONTACT_COPY.assistantBody, english)}</p>
          <Button variant="outline" size="sm" className="reviews-outline" onClick={onOpenChatbot}>{t(CONTACT_COPY.askAssistant, english)}</Button>
        </section>
        <section aria-labelledby="contact-other-ways">
          <h2 id="contact-other-ways" className={styles.sideTitle}>{t(CONTACT_COPY.otherWays, english)}</h2>
          <ContactFacts english={english} />
        </section>
      </aside>
    </div>
  );
}

function NewMessage({ form, english, onBack }) {
  const {
    subject, setSubject, description, setDescription, message, setMessage,
    linkedChoice, setLinkedChoice, linkables, linkError, loadLinkables,
    newImageFile, pickNewImage, fieldErrors, setFieldErrors, error, isSubmitting, handleSubmitNew,
  } = form;
  return (
    <form className={styles.form} onSubmit={handleSubmitNew} noValidate autoComplete="off" aria-labelledby="contact-new-title">
      <div className={styles.mainHead}>
        {onBack}
        <h2 id="contact-new-title" className={styles.mainTitle}>{t(CONTACT_COPY.newMessage, english)}</h2>
      </div>
      {error ? <p className={styles.formError} role="alert">{error}</p> : null}
      <InputField
        label={english ? 'Subject' : 'الموضوع'}
        placeholder={english ? 'Message subject…' : 'موضوع الرسالة…'}
        name="subject"
        disabled={isSubmitting}
        value={subject}
        onChange={(e) => {
          setSubject(e.target.value);
          if (fieldErrors.subject) setFieldErrors((prev) => ({ ...prev, subject: '' }));
        }}
        required
        error={fieldErrors.subject}
      />

      <label className={styles.fieldLabel}>
        <span>{english ? 'Link to one of your records (optional)' : 'ربط بسجل يعود لك (اختياري)'}</span>
        <select
          name="linkedRecord"
          disabled={isSubmitting}
          className={styles.selectField}
          value={linkedChoice}
          onChange={(e) => setLinkedChoice(e.target.value)}
        >
          <option value="">{english ? 'General inquiry or complaint' : 'استفسار أو شكوى عامة'}</option>
          {linkables.orders.length > 0 ? (
            <optgroup label={english ? 'My Orders' : 'طلباتي'}>
              {linkables.orders.map((o) => (
                <option key={`order:${o.id}`} value={`order:${o.id}`}>
                  {linkedLabel(o, english)}
                </option>
              ))}
            </optgroup>
          ) : null}
          {linkables.return_requests.length > 0 ? (
            <optgroup label={english ? 'My Return Requests' : 'طلبات الإرجاع'}>
              {linkables.return_requests.map((r) => (
                <option key={`return_request:${r.id}`} value={`return_request:${r.id}`}>
                  {linkedLabel(r, english)}
                </option>
              ))}
            </optgroup>
          ) : null}
          {linkables.special_orders.length > 0 ? (
            <optgroup label={english ? 'My Custom and Wholesale Orders' : 'الطلبات المخصصة وطلبات الجملة'}>
              {linkables.special_orders.map((s) => (
                <option key={`special_order:${s.id}`} value={`special_order:${s.id}`}>
                  {linkedLabel(s, english)}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </label>
      {linkError ? (
        <LoadErrorCard compact title={linkError} retryLabel={english ? 'Try again' : 'إعادة المحاولة'} onRetry={() => void loadLinkables()} />
      ) : null}

      <InputField
        label={english ? 'Short description (optional)' : 'وصف مختصر (اختياري)'}
        placeholder={english ? 'Brief summary of your request…' : 'وصف موجز لطلبك أو استفسارك…'}
        name="description"
        disabled={isSubmitting}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />

      <InputField
        label={english ? 'Message' : 'الرسالة'}
        textarea
        placeholder={english ? 'Write your message here…' : 'اكتب رسالتك هنا…'}
        rows={5}
        name="message"
        disabled={isSubmitting}
        value={message}
        onChange={(e) => {
          setMessage(e.target.value);
          if (fieldErrors.message) setFieldErrors((prev) => ({ ...prev, message: '' }));
        }}
        required
        error={fieldErrors.message}
      />

      <div className={styles.attachRow}>
        <PhotoInput
          onPick={pickNewImage}
          disabled={isSubmitting}
          errorId={fieldErrors.image ? 'contact-image-error' : undefined}
          fileLabel={english ? 'Attach image to support request' : 'إرفاق صورة مع طلب الدعم'}
          label={english ? 'Attach image (optional)' : 'إرفاق صورة (اختياري)'}
          className={styles.secondaryBtn}
        >
          <ImagePlus size={16} aria-hidden="true" />
          <span>{english ? 'Attach image (optional)' : 'إرفاق صورة (اختياري)'}</span>
        </PhotoInput>
        {newImageFile ? <PhotoChip file={newImageFile} disabled={isSubmitting} english={english} onRemove={() => pickNewImage(null)} /> : null}
        <small className={styles.muted}>{t(CONTACT_COPY.photoHint, english)}</small>
      </div>
      {fieldErrors.image ? (
        <PhotoError id="contact-image-error" english={english} onRemove={() => pickNewImage(null)}>
          {fieldErrors.image}
        </PhotoError>
      ) : null}
      <Button variant="primary" full type="submit" loading={isSubmitting}>
        {isSubmitting
          ? (english ? 'Sending…' : 'جارٍ الإرسال…')
          : (english ? 'Send support message' : 'إرسال المراسلة')}
      </Button>
    </form>
  );
}

function Thread({ support, english, onBack }) {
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
          compact title={english ? 'Unable to load the conversation' : 'تعذّر تحميل المحادثة'}
          description={support.threadError} retryLabel={english ? 'Try again' : 'إعادة المحاولة'}
          onRetry={() => void support.loadThread(activeConversation.id)}
        />
      ) : null}
      <div className={styles.threadBody}>
        <MessageList messages={messages} english={english} loading={loadingThread} />
      </div>
      <p className={styles.teamNote}>{t(CONTACT_COPY.teamNote, english)}</p>
      <ReplyComposer
        {...support.reply}
        english={english}
        label={t(CONTACT_COPY.replyLabel, english)}
        placeholder={t(CONTACT_COPY.replyPlaceholder, english)}
      >
        {activeConversation.status === 'closed' ? (
          <p className={styles.reopen} role="status">{t(CONTACT_COPY.reopenNote, english)}</p>
        ) : null}
      </ReplyComposer>
    </section>
  );
}

export function ContactPage(props) {
  const { session } = useApi();
  const user = session?.user;
  return <SupportDesk key={user?.id ?? 'guest'} customer={user} {...props} />;
}

function SupportDesk({ customer, onNavigate, onOpenChatbot }) {
  const { preferences: { language: lang, theme } } = useAuthPreferences();
  const english = lang === 'en';
  const dir = english ? 'ltr' : 'rtl';
  const support = useCustomerSupport(customer, english);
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
    <div className={`reviews-surface ${styles.page}`} data-support-theme={theme} data-auth-theme={theme} lang={lang} dir={dir}>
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
            <AuthPreferenceControls />
          </div>
        </header>

        {!isLoggedIn ? (
          <Visitor english={english} onNavigate={onNavigate} onOpenChatbot={onOpenChatbot} />
        ) : (
          <div className={styles.desk} data-mobile-view={mobileView}>
            <aside className={styles.side} aria-labelledby="contact-list-title">
              <div className={styles.sideHead}>
                <h2 id="contact-list-title" className={styles.sideTitle}>
                  {t(CONTACT_COPY.conversations, english)}
                  {totalUnread > 0 ? <span className={styles.count}>{formatNumber(totalUnread, english)}</span> : null}
                </h2>
                <Button variant="primary" size="sm" icon={Plus} onClick={support.startNew}>
                  {english ? 'New message' : 'رسالة جديدة'}
                </Button>
              </div>
              <div className={styles.list}>
                {listError && !loadingList ? (
                  <LoadErrorCard
                    compact title={english ? 'Unable to load conversations' : 'تعذّر تحميل محادثات الدعم'}
                    description={listError} retryLabel={english ? 'Try again' : 'إعادة المحاولة'}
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
                <ContactFacts english={english} />
              </section>
            </aside>

            <div className={styles.main}>
              {threadOpen
                ? <Thread key={selectedId} support={support} english={english} onBack={back} />
                : <NewMessage form={support.form} english={english} onBack={back} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ContactPage;
