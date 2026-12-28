// The part of Markdown that the assistant writes: headings, bold, lists and links. It becomes a plain tree that Said.tsx
// draws with React, so nothing in an answer is ever read as HTML, and a link keeps only http(s) addresses.
// Markers without an end (an answer still being written, a stray "**") are dropped instead of shown.
// The assistant does not know the store's phone number. It writes {phone}, and the line of that name in lib/contact.ts comes here.
import { formatAmount } from '@shared/staffCurrency.mjs';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { STORE_CONTACT, type ContactLine } from '../lib/contact';

export type Inline =
  | { type: 'text' | 'money' | 'code'; value: string }
  | { type: 'strong' | 'em'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] }
  | { type: 'contact'; href: string; text: string };
export type Block =
  | { type: 'heading'; level: number; children: Inline[] }
  | { type: 'paragraph'; lines: Inline[][] }
  | { type: 'list'; ordered: boolean; start: number; items: Inline[][] };

const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const ORDERED = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s*>\s?(.*)$/;
const INLINE = /(\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+)|\*([^*\s][^*\n]*?)\*|\{(\w+)\})/g;
const STRAY = /\*\*|__|`|^#{1,6}(?=\s|$)|\{\w*$/g;
/** The name of a line as the address of a link, or as code: the line itself is wanted. */
const DRESSED = /\[([^\]\n]+)\]\((\{\w+\})\)|`(\{\w+\})`/g;
const ADDRESS = /https?:\/\/[^\s<]+/g;

// Only prose gets the shop's money format. A sign belongs to an amount only when no amount comes right before it:
// in "$50-$100" or "50-100 $" the hyphen joins a range and stays a hyphen.
const PRICE = /(?:(?<![0-9][\s$]*)([+−-]\s*))?(?:\$\s*(\d+(?:,\d{3})*(?:\.\d+)?)|(\d+(?:,\d{3})*(?:\.\d+)?)\s*\$(?!\d))/g;

// Rounds half a cent up on the digits as written: 1.005 is $1.01, not the $1.00 of its binary value.
const cents = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, useGrouping: false });
function dollars(sign: string, amount: string) {
  const digits: string = formatAmount(cents.format(Number(amount.replaceAll(',', ''))));
  return `${sign === '+' ? '+' : sign && digits !== '0' ? '−' : ''}$${digits}`;
}

function text(words: string): Inline[] {
  const clean = words.replace(STRAY, ''), nodes: Inline[] = [];
  let from = 0;
  for (const match of clean.matchAll(PRICE)) {
    if (match.index > from) nodes.push({ type: 'text', value: clean.slice(from, match.index) });
    nodes.push({ type: 'money', value: dollars((match[1] ?? '').trim(), match[2] ?? match[3]) });
    from = match.index + match[0].length;
  }
  if (from < clean.length) nodes.push({ type: 'text', value: clean.slice(from) });
  return nodes;
}

const lineOf = (name: string) => (Object.hasOwn(STORE_CONTACT, name.toLowerCase()) ? STORE_CONTACT[name.toLowerCase() as ContactLine] : undefined);

export function parseInline(words: string): Inline[] {
  const nodes: Inline[] = [];
  let from = 0;
  for (const match of words.matchAll(INLINE)) {
    if (match.index > from) nodes.push(...text(words.slice(from, match.index)));
    const [whole, , stars, underscores, code, label, address, bare, em, name] = match, strong = stars ?? underscores, line = name && lineOf(name);
    if (strong !== undefined) nodes.push({ type: 'strong', children: parseInline(strong) });
    else if (code !== undefined) nodes.push({ type: 'code', value: code });
    else if (label !== undefined) nodes.push({ type: 'link', href: address, children: parseInline(label) });
    else if (bare !== undefined) nodes.push({ type: 'link', href: bare, children: [{ type: 'text', value: bare }] });
    else if (em !== undefined) nodes.push({ type: 'em', children: parseInline(em) });
    else if (line) nodes.push({ type: 'contact', ...line });
    else nodes.push({ type: 'text', value: whole });
    from = match.index + whole.length;
  }
  if (from < words.length) nodes.push(...text(words.slice(from)));
  return nodes;
}

/** The model may answer with Arabic digits and separators: a number reads as everywhere in the shop (decisions/0037). */
const latin = (words: string) => (toLatinDigits(words) as string).replace(/(?<=[0-9])[٬٫](?=[0-9])/g, (mark) => (mark === '٬' ? ',' : '.'));

export function parseMarkdown(words: string): Block[] {
  const blocks: Block[] = [];
  let open = null as Block | null;
  const close = () => { if (open) blocks.push(open); open = null; };
  for (const raw of latin(words).replace(DRESSED, (_, label = '', named, code) => (named ? `${label} ${named}` : code)).split('\n')) {
    const line = raw.trimEnd(), heading = HEADING.exec(line);
    if (!line.trim() || RULE.test(line)) { close(); continue; }
    if (heading) { close(); blocks.push({ type: 'heading', level: heading[1].length, children: parseInline(heading[2]) }); continue; }
    const bullet = BULLET.exec(line), numbered = bullet ? null : ORDERED.exec(line);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      let list: Block | null = open;
      if (list?.type !== 'list' || list.ordered !== ordered) { close(); list = { type: 'list', ordered, start: numbered ? Number(numbered[1]) : 1, items: [] }; }
      list.items.push(parseInline(numbered ? numbered[2] : bullet![1]));
      open = list;
      continue;
    }
    let paragraph: Block | null = open;
    if (paragraph?.type !== 'paragraph') { close(); paragraph = { type: 'paragraph', lines: [] }; }
    paragraph.lines.push(parseInline(QUOTE.exec(line)?.[1] ?? line));
    open = paragraph;
  }
  close();
  return blocks;
}

/** What the customer wrote stays as it was typed; only the addresses in it become links. */
export function parsePlain(words: string): Inline[][] {
  return words.split('\n').map((line) => {
    const nodes: Inline[] = [];
    let from = 0;
    for (const match of line.matchAll(ADDRESS)) {
      if (match.index > from) nodes.push({ type: 'text', value: line.slice(from, match.index) });
      nodes.push({ type: 'link', href: match[0], children: [{ type: 'text', value: match[0] }] });
      from = match.index + match[0].length;
    }
    if (from < line.length) nodes.push({ type: 'text', value: line.slice(from) });
    return nodes;
  });
}
