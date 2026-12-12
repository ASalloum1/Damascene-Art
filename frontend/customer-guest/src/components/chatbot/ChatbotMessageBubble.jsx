/**
 * ChatbotMessageBubble — a single message bubble.
 *
 * Props:
 *   message: {
 *     id: string,
 *     role: 'user' | 'assistant' | 'system',
 *     content: string,
 *     createdAt: number,
 *     error?: { kind: 'network'|'server'|'too_long'|'rate_limited', message: string } | null
 *   }
 *   isStreaming?: boolean        — true while assistant content is still arriving
 *   notSent?: boolean            — the user message whose reply failed (#252 round 3: the
 *                                  failure toast only informs; this message is the resend)
 *   onResend?: (id) => void      — makes a not-sent message a button that resends it
 *   resendDisabled?: boolean     — while a reply is pending
 *   copy?: object                — chatbotCopy dictionary (Arabic by default)
 *
 * Behaviour:
 *   - Auto-detects per-bubble `dir`: counts Arabic characters; ratio > 0.3 → rtl, else ltr.
 *   - Assistant replies render a safe Markdown subset (chatbotMarkdown.js) as
 *     React elements: no raw HTML, http(s) links only. User text stays plain.
 *   - Errored messages are not rendered here (ChatbotMessageList skips them): the drawer
 *     shows the failure as a toast. ADR 0025's error bubble changes at implementation.
 */

import React, { useMemo } from 'react';
import { CircleAlert } from 'lucide-react';
import { parseMarkdown } from './chatbotMarkdown.js';
import { CHATBOT_COPY_AR } from './chatbotCopy.js';
import styles from './ChatbotMessageBubble.module.css';

// Arabic Unicode block: U+0600–U+06FF (and supplementary forms via the same range here).
const ARABIC_RE = /[؀-ۿ]/g;
const URL_RE = /https?:\/\/[^\s<]+/g;

/**
 * Returns 'rtl' when at least 30% of the (alphabetic) characters in `text` are Arabic.
 * Falls back to 'rtl' for empty strings to match the storefront default.
 */
function detectDir(text) {
  if (!text) return 'rtl';
  const arabicMatches = text.match(ARABIC_RE);
  const arabicCount = arabicMatches ? arabicMatches.length : 0;
  // Count non-whitespace as the denominator so emoji/URLs don't dominate the ratio.
  const meaningful = text.replace(/\s+/g, '').length || 1;
  return arabicCount / meaningful > 0.3 ? 'rtl' : 'ltr';
}

function renderInline(nodes) {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'strong':
        return <strong key={index}>{renderInline(node.children)}</strong>;
      case 'em':
        return <em key={index}>{renderInline(node.children)}</em>;
      case 'code':
        return <code key={index} className={styles.code}>{node.value}</code>;
      case 'link':
        return (
          <a key={index} className={styles.link} href={node.href} target="_blank" rel="noopener noreferrer">
            {renderInline(node.children)}
          </a>
        );
      default:
        return <React.Fragment key={index}>{node.value}</React.Fragment>;
    }
  });
}

function renderLines(lines) {
  return lines.map((line, index) => (
    <React.Fragment key={index}>
      {index > 0 ? <br /> : null}
      {renderInline(line)}
    </React.Fragment>
  ));
}

/** Assistant reply: Markdown blocks as semantic elements. */
function renderMarkdown(text) {
  return parseMarkdown(text).map((block, index) => {
    if (block.type === 'heading') {
      // The drawer title is an h2, so reply headings start at h3.
      const Heading = block.level <= 2 ? 'h3' : 'h4';
      return <Heading key={index} className={styles.heading}>{renderInline(block.children)}</Heading>;
    }
    if (block.type === 'list') {
      const items = block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>);
      return block.ordered ? (
        <ol key={index} className={styles.list} start={block.start}>{items}</ol>
      ) : (
        <ul key={index} className={styles.list}>{items}</ul>
      );
    }
    return <p key={index} className={styles.paragraph}>{renderLines(block.lines)}</p>;
  });
}

/** Splits a plain line into text and link nodes (URLs only, no Markdown). */
function linkifyLine(line) {
  const nodes = [];
  let lastIndex = 0;
  for (const match of line.matchAll(URL_RE)) {
    if (match.index > lastIndex) nodes.push({ type: 'text', value: line.slice(lastIndex, match.index) });
    nodes.push({ type: 'link', href: match[0], children: [{ type: 'text', value: match[0] }] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < line.length) nodes.push({ type: 'text', value: line.slice(lastIndex) });
  return nodes;
}

/** User text: plain lines with linked URLs, shown exactly as typed. */
function renderPlain(text) {
  return <p className={styles.paragraph}>{renderLines((text || '').split('\n').map(linkifyLine))}</p>;
}

function ChatbotMessageBubbleImpl({ message, isStreaming = false, notSent = false, onResend, resendDisabled = false, copy = CHATBOT_COPY_AR }) {
  const role = message?.role || 'assistant';
  const isUser = role === 'user';
  const isSystem = role === 'system';
  const text = message?.content || '';

  const dir = detectDir(text);

  // Parse only when the text changes: while a reply streams, earlier
  // bubbles keep their memoized output.
  const body = useMemo(
    () => (isUser ? renderPlain(text) : renderMarkdown(text)),
    [isUser, text],
  );

  const variantClass = isUser
    ? styles.user
    : isSystem
      ? styles.system
      : styles.assistant;

  // #252 round 3 (owner): as in WhatsApp, the failed message itself resends it. The whole
  // bubble and its hint are one real button; the plain text avoids links inside a button.
  if (notSent && onResend) {
    return (
      <div className={`${styles.row} ${styles.rowUser}`}>
        <button
          type="button"
          className={styles.resend}
          onClick={() => onResend(message.id)}
          disabled={resendDisabled}
          aria-label={copy.resendLabel(text)}
        >
          <span className={`${styles.bubble} ${variantClass} ${styles.notSentBubble}`} dir={dir}>
            <span className={`${styles.content} ${styles.paragraph}`}>{text}</span>
          </span>
          <span className={styles.notSent} aria-hidden="true">
            <CircleAlert size={13} strokeWidth={2} />
            {copy.notSent}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`${styles.row} ${isUser ? styles.rowUser : styles.rowAssistant}`}
      role={isSystem ? 'status' : undefined}
    >
      <div
        className={`${styles.bubble} ${variantClass} ${notSent ? styles.notSentBubble : ''}`}
        dir={dir}
        aria-busy={isStreaming || undefined}
      >
        <div className={styles.content}>
          {body}
          {isStreaming ? (
            <span className={styles.caret} aria-hidden="true">▍</span>
          ) : null}
        </div>
      </div>
      {notSent ? (
        <span className={styles.notSent}>
          <CircleAlert size={13} strokeWidth={2} aria-hidden="true" />
          {copy.notSent}
        </span>
      ) : null}
    </div>
  );
}

export const ChatbotMessageBubble = React.memo(ChatbotMessageBubbleImpl);

export default ChatbotMessageBubble;
