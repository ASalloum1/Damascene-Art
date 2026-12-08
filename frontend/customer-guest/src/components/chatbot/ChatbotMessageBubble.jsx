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
 *   onRetry?: () => void         — called when the user clicks the inline retry button
 *   copy?: object                — chatbotCopy dictionary (Arabic by default)
 *
 * Behaviour:
 *   - Auto-detects per-bubble `dir`: counts Arabic characters; ratio > 0.3 → rtl, else ltr.
 *   - Assistant replies render a safe Markdown subset (chatbotMarkdown.js) as
 *     React elements: no raw HTML, http(s) links only. User text stays plain.
 *   - Error bubbles show the copy for their error kind in the current language.
 */

import React, { useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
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

function ChatbotMessageBubbleImpl({ message, isStreaming = false, onRetry, copy = CHATBOT_COPY_AR }) {
  const role = message?.role || 'assistant';
  const isUser = role === 'user';
  const isSystem = role === 'system';
  const hasError = Boolean(message?.error);
  const errorText = hasError
    ? copy.errors[message.error.kind] || message.error.message || copy.fallbackError
    : '';
  const text = hasError ? errorText : message?.content || '';

  const dir = detectDir(text);

  // Parse only when the text changes: while a reply streams, earlier
  // bubbles keep their memoized output.
  const body = useMemo(() => {
    if (hasError) return <p className={styles.paragraph}>{text}</p>;
    return isUser ? renderPlain(text) : renderMarkdown(text);
  }, [hasError, isUser, text]);

  const variantClass = isUser
    ? styles.user
    : isSystem
      ? styles.system
      : styles.assistant;

  const errorClass = hasError ? styles.errored : '';

  // Rendering rules to avoid duplicating the error message:
  //   • System bubbles: their styling IS the error chrome — show the error
  //     text, skip the errorRow (and the retry, which doesn't help for 'too_long').
  //   • Assistant bubbles in an error state: render only the errorRow + retry.
  //     The bubble border still visually marks the error.
  //   • All other bubbles: normal content rendering.
  const showContent = !hasError || isSystem;
  const showErrorRow = hasError && !isSystem;

  return (
    <div
      className={`${styles.row} ${isUser ? styles.rowUser : styles.rowAssistant}`}
      role={isSystem ? 'status' : undefined}
    >
      <div
        className={`${styles.bubble} ${variantClass} ${errorClass}`}
        dir={dir}
        aria-busy={isStreaming || undefined}
        data-error-kind={hasError ? message.error.kind : undefined}
      >
        {showContent ? (
          <div className={styles.content}>
            {body}
            {isStreaming ? (
              <span className={styles.caret} aria-hidden="true">▍</span>
            ) : null}
          </div>
        ) : null}

        {showErrorRow ? (
          <div className={styles.errorRow}>
            <span className={styles.errorMsg}>{errorText}</span>
            {onRetry ? (
              <button
                type="button"
                className={styles.retryBtn}
                onClick={onRetry}
              >
                <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
                <span>{copy.retry}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export const ChatbotMessageBubble = React.memo(ChatbotMessageBubbleImpl);

export default ChatbotMessageBubble;
