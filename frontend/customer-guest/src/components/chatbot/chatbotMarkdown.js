// chatbotMarkdown — a small Markdown subset for assistant replies.
//
// The model formats answers with headings, bold, lists and links. This
// parser turns that text into a plain tree that ChatbotMessageBubble maps to
// React elements, so the reply is never injected as HTML: every string ends up
// as a text node, and links only keep http(s) URLs.
//
// Supported: # headings, paragraphs and line breaks, - * • bullet lists,
// 1. 1) numbered lists, **bold** / __bold__, *italic*, `code`,
// [label](https://…) and bare https:// URLs. Unclosed markers (a reply still
// typing, or a stray "**") are dropped instead of shown raw.

import { toLatinDigits } from '../../utils/locale.js';
import { formatCurrency } from '../../utils/currency.js';

const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET_RE = /^\s*[-*•]\s+(.*)$/;
const ORDERED_RE = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const RULE_RE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;
const INLINE_RE = /(\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+)|\*([^*\s][^*\n]*?)\*)/g;
const STRAY_MARKERS_RE = /\*\*|__|`|^#{1,6}(?=\s|$)/g;

// Only prose gets dollar formatting. Keep URLs, inline code and user messages intact.
// A sign marks a negative or added amount only when no amount comes right before it:
// in "$50-$100" or "50-100 $" the hyphen joins a range and stays a hyphen.
const PRICE_RE = /(?:(?<![0-9][\s$]*)([+−-]\s*))?(?:\$\s*(\d+(?:,\d{3})*(?:\.\d+)?)|(\d+(?:,\d{3})*(?:\.\d+)?)\s*\$(?!\d))/g;

function appendText(nodes, text) {
  const clean = text.replace(STRAY_MARKERS_RE, '');
  let start = 0;
  for (const match of clean.matchAll(PRICE_RE)) {
    if (match.index > start) nodes.push({ type: 'text', value: clean.slice(start, match.index) });
    const [, sign = '', prefixAmount, suffixAmount] = match;
    nodes.push({ type: 'money', value: formatCurrency(sign.trim() + (prefixAmount ?? suffixAmount)) });
    start = match.index + match[0].length;
  }
  if (start < clean.length) nodes.push({ type: 'text', value: clean.slice(start) });
}

/**
 * Inline nodes: { type: 'text'|'money', value } | { type: 'strong'|'em', children }
 * | { type: 'code', value } | { type: 'link', href, children }.
 */
export function parseInline(text) {
  const nodes = [];
  let lastIndex = 0;
  // matchAll works on a copy of the regex, so the recursion below cannot
  // reset this loop's position.
  for (const match of text.matchAll(INLINE_RE)) {
    if (match.index > lastIndex) {
      appendText(nodes, text.slice(lastIndex, match.index));
    }
    const [, , strongStars, strongUnderscores, code, label, labelHref, bareUrl, em] = match;
    if (strongStars !== undefined || strongUnderscores !== undefined) {
      nodes.push({ type: 'strong', children: parseInline(strongStars ?? strongUnderscores) });
    } else if (code !== undefined) {
      nodes.push({ type: 'code', value: code });
    } else if (label !== undefined) {
      nodes.push({ type: 'link', href: labelHref, children: parseInline(label) });
    } else if (bareUrl !== undefined) {
      nodes.push({ type: 'link', href: bareUrl, children: [{ type: 'text', value: bareUrl }] });
    } else if (em !== undefined) {
      nodes.push({ type: 'em', children: parseInline(em) });
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    appendText(nodes, text.slice(lastIndex));
  }
  return nodes;
}

const ARABIC_NUMBER_SEPARATOR = /(?<=[0-9])[٬٫](?=[0-9])/g;

function toLatinNumbers(text) {
  return toLatinDigits(text).replace(ARABIC_NUMBER_SEPARATOR, (separator) => (separator === '٬' ? ',' : '.'));
}

/**
 * Block nodes: { type: 'heading', level, children } | { type: 'paragraph',
 * lines: Inline[][] } | { type: 'list', ordered, start, items: Inline[][] }.
 * The model may answer with Eastern Arabic digits; the reply shows 0-9
 * (ADR 0037), so digits are converted before parsing, list numbers included.
 * The Arabic thousands (٬) and decimal (٫) separators become "," and "."
 * only between two digits, so a number reads like the formatters' output.
 */
export function parseMarkdown(text) {
  const blocks = [];
  let paragraph = null;
  let list = null;

  const closeParagraph = () => {
    if (paragraph) blocks.push(paragraph);
    paragraph = null;
  };
  const closeList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (const rawLine of toLatinNumbers(String(text || '')).split('\n')) {
    const line = rawLine.replace(/\s+$/, '');

    if (line.trim() === '' || RULE_RE.test(line)) {
      closeParagraph();
      closeList();
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      closeParagraph();
      closeList();
      blocks.push({ type: 'heading', level: heading[1].length, children: parseInline(heading[2]) });
      continue;
    }

    const bullet = BULLET_RE.exec(line);
    const ordered = bullet ? null : ORDERED_RE.exec(line);
    if (bullet || ordered) {
      closeParagraph();
      const isOrdered = Boolean(ordered);
      if (!list || list.ordered !== isOrdered) {
        closeList();
        list = { type: 'list', ordered: isOrdered, start: isOrdered ? Number(ordered[1]) : 1, items: [] };
      }
      list.items.push(parseInline(isOrdered ? ordered[2] : bullet[1]));
      continue;
    }

    const quote = QUOTE_RE.exec(line);
    const content = quote ? quote[1] : line;
    closeList();
    if (!paragraph) paragraph = { type: 'paragraph', lines: [] };
    paragraph.lines.push(parseInline(content));
  }

  closeParagraph();
  closeList();
  return blocks;
}
