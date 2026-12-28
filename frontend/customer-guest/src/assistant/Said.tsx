import { Fragment, memo, type ReactNode } from 'react';
import { parseMarkdown, parsePlain, type Inline } from './markdown';

const inline = (nodes: Inline[]): ReactNode => nodes.map((node, i) => {
  switch (node.type) {
    case 'money': return <bdi key={i} dir="ltr" className="money">{node.value}</bdi>;
    case 'strong': return <strong key={i}>{inline(node.children)}</strong>;
    case 'em': return <em key={i}>{inline(node.children)}</em>;
    case 'code': return <code key={i}>{node.value}</code>;
    case 'link': return <a key={i} href={node.href} target="_blank" rel="noopener noreferrer"><bdi>{inline(node.children)}</bdi></a>;
    case 'contact': return <a key={i} href={node.href} {...(node.href.startsWith('https:') && { target: '_blank', rel: 'noreferrer' })}><bdi dir="ltr">{node.text}</bdi></a>;
    default: return <Fragment key={i}>{node.value}</Fragment>;
  }
});
const lines = (all: Inline[][]) => all.map((line, i) => <Fragment key={i}>{i > 0 && <br />}{inline(line)}</Fragment>);

/** What the customer wrote, as it was typed: the lines stay, and addresses become links. A paragraph. */
export const Question = memo(function Question({ children }: { children: string }) {
  return <p dir="auto">{lines(parsePlain(children))}</p>;
});

/**
 * What the assistant wrote: paragraphs, headings (h3 and h4, for a window whose title is an h2), lists, links and prices, all
 * without a look. Each part finds its own direction: a price or an English name in the first line does not turn the rest.
 */
export const Answer = memo(function Answer({ children }: { children: string }) {
  return parseMarkdown(children).map((block, i) => {
    if (block.type === 'heading') {
      const Heading = block.level <= 2 ? 'h3' : 'h4';
      return <Heading key={i} dir="auto">{inline(block.children)}</Heading>;
    }
    if (block.type === 'list') {
      const items = block.items.map((item, n) => <li key={n}>{inline(item)}</li>);
      return block.ordered ? <ol key={i} dir="auto" start={block.start}>{items}</ol> : <ul key={i} dir="auto">{items}</ul>;
    }
    return <p key={i} dir="auto">{lines(block.lines)}</p>;
  });
});
