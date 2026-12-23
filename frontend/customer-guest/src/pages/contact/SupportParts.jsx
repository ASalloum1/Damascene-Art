import { useEffect, useRef, useState } from 'react';
import { useConnectionStatus } from '@laravel/echo-react';
import {
  Clock, Link2, Mail, MapPin, MessageCircle, Phone, Wifi, WifiOff,
} from 'lucide-react';
import { formatNumber, formatDayLabel, formatMessageStamp, formatShortStamp } from './format.js';
import { CONTACT_COPY, CONTACT_FACTS, linkedPrefix, previewText, t } from './contactCopy.js';
import { PageLink } from '../../components/PageLink.jsx';
import { toLatinDigits } from '../../utils/locale.js';
import styles from './SupportParts.module.css';

const FACT_ICONS = { mail: Mail, phone: Phone, whatsapp: MessageCircle, place: MapPin, hours: Clock };

export function ContactFacts({ english, className = '', onNavigate }) {
  return (
    <ul className={`${styles.facts} ${className}`}>
      {CONTACT_FACTS.map((fact) => {
        const Icon = FACT_ICONS[fact.icon];
        // WhatsApp opens beside the page, which may hold a half-written message.
        const away = fact.href?.startsWith('https:') ? { target: '_blank', rel: 'noreferrer' } : null;
        return (
          <li key={fact.icon} className={styles.fact}>
            <Icon size={16} aria-hidden="true" className={styles.factIcon} />
            {fact.page ? <PageLink page={fact.page} onNavigate={onNavigate}>{t(fact.value, english)}</PageLink> : (
              <a href={fact.href} {...away}>
                {fact.value ? t(fact.value, english) : null}
                {fact.text ? <bdi dir="ltr">{fact.text}</bdi> : null}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function StatusPill({ status, english }) {
  const closed = status === 'closed';
  return (
    <span className={styles.status} data-tone={closed ? 'closed' : 'open'}>
      {t(closed ? CONTACT_COPY.closed : CONTACT_COPY.open, english)}
    </span>
  );
}

export function LinkedTag({ record, english }) {
  if (!record) return null;
  return (
    <span className={styles.linked}>
      <Link2 size={12} aria-hidden="true" />
      <span>
        {linkedPrefix(record, english)}
        {record.type !== 'store_rating' && record.reference ? (
          <> <bdi dir={record.type === 'product_review' ? 'auto' : 'ltr'}>{toLatinDigits(record.reference)}</bdi></>
        ) : null}
      </span>
    </span>
  );
}

/** Must render inside the customer's Echo context (ensureCustomerEcho returned true). */
export function ConnectionPill({ english, onReconnected }) {
  const status = useConnectionStatus();
  const previous = useRef(status);
  const reconnected = useRef(onReconnected);
  useEffect(() => {
    reconnected.current = onReconnected;
  }, [onReconnected]);
  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    if (status === 'connected' && before && before !== 'connected') reconnected.current?.();
  }, [status]);
  const connected = status === 'connected';
  return (
    <span className={styles.connection} data-connected={connected ? 'true' : 'false'} role="status">
      {connected ? <Wifi size={14} aria-hidden="true" /> : <WifiOff size={14} aria-hidden="true" />}
      <span>{t(connected ? CONTACT_COPY.live : CONTACT_COPY.connecting, english)}</span>
    </span>
  );
}

/** A conversation row: subject, time, status, linked record, last message, unread count. */
export function ConversationRow({ conversation, english, active, onOpen, compact = false }) {
  const fromTeam = conversation.last_message?.sender_role === 'support_team';
  const unread = Number(conversation.unread_count) || 0;
  const count = formatNumber(unread, english);
  return (
    <button
      type="button"
      className={styles.row}
      data-active={active ? 'true' : 'false'}
      data-unread={unread > 0 ? 'true' : 'false'}
      data-compact={compact ? 'true' : 'false'}
      aria-current={active ? 'true' : undefined}
      onClick={() => onOpen(conversation.id)}
    >
      <span className={styles.rowTop}>
        <span className={styles.rowSubject}><bdi>{toLatinDigits(conversation.subject)}</bdi></span>
        <time className={styles.rowTime} dateTime={conversation.last_message_at ?? undefined}>
          {formatShortStamp(conversation.last_message_at, english)}
        </time>
      </span>
      <span className={styles.rowPreview}>
        {conversation.last_message ? (
          <span className={styles.rowSender}>{t(fromTeam ? CONTACT_COPY.supportTeam : CONTACT_COPY.you, english)}: </span>
        ) : null}
        <bdi>{toLatinDigits(previewText(conversation, english))}</bdi>
      </span>
      <span className={styles.rowMeta}>
        <StatusPill status={conversation.status} english={english} />
        <LinkedTag record={conversation.linked_record} english={english} />
        {unread > 0 ? (
          <span className={`centred-digits ${styles.unread}`} aria-label={`${count} ${t(CONTACT_COPY.unread, english)}`}>{count}</span>
        ) : null}
      </span>
    </button>
  );
}

export function ListSkeleton({ english, rows = 3 }) {
  return (
    <div className={styles.skeletonList} role="status" aria-label={t(CONTACT_COPY.loadingList, english)}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={styles.skeletonRow} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}

/** Messages grouped by day; the customer's on the end side, «فريق الدعم» on the start side. */
export function MessageList({ messages, english, loading }) {
  const endRef = useRef(null);
  const [lightbox, setLightbox] = useState(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  if (loading && messages.length === 0) {
    return (
      <div className={styles.messages} role="status" aria-label={t(CONTACT_COPY.loadingThread, english)}>
        <div className={styles.bubbleSkeleton} data-own="false" />
        <div className={styles.bubbleSkeleton} data-own="true" />
      </div>
    );
  }

  const days = messages.map((message) => formatDayLabel(message.created_at, english));
  return (
    <div className={styles.messages} aria-live="polite">
      {messages.map((message, index) => {
        const own = message.sender_role === 'customer';
        const day = days[index];
        const showDay = index === 0 || day !== days[index - 1];
        return (
          <div key={message.id} className={styles.messageGroup}>
            {showDay ? <p className={styles.day}><span>{day}</span></p> : null}
            <div className={styles.message} data-own={own ? 'true' : 'false'}>
              <p className={styles.sender}>
                {t(own ? CONTACT_COPY.you : CONTACT_COPY.supportTeam, english)}
                <time dateTime={message.created_at}>{formatMessageStamp(message.created_at, english)}</time>
              </p>
              <div className={styles.bubble}>
                {message.body ? <p dir="auto">{toLatinDigits(message.body)}</p> : null}
                {(message.attachments ?? []).map((attachment) => (
                  <button
                    key={attachment.id}
                    type="button"
                    className={styles.attachment}
                    onClick={() => setLightbox(attachment.url)}
                    aria-label={t(CONTACT_COPY.imageMessage, english)}
                  >
                    <img src={attachment.url} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })}
      <div ref={endRef} />
      {lightbox ? (
        <div className={styles.lightbox} role="dialog" aria-modal="true" aria-label={t(CONTACT_COPY.imageMessage, english)} onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" />
        </div>
      ) : null}
    </div>
  );
}
