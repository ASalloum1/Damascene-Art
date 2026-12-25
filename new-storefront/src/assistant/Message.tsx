import { CircleAlert } from 'lucide-react';
import { Fragment, memo, useMemo, type ReactNode } from 'react';
import { resend, type Message as Written } from './chat';
import { parseMarkdown, parsePlain, type Inline } from './markdown';
import type { Words } from './words';

const inline = (nodes: Inline[]): ReactNode => nodes.map((node, i) => {
  switch (node.type) {
    case 'money': return <bdi key={i} dir="ltr" className="money">{node.value}</bdi>;
    case 'strong': return <strong key={i}>{inline(node.children)}</strong>;
    case 'em': return <em key={i}>{inline(node.children)}</em>;
    case 'code': return <code key={i}>{node.value}</code>;
    case 'link': return <a key={i} href={node.href} target="_blank" rel="noopener noreferrer"><bdi>{inline(node.children)}</bdi></a>;
    default: return <Fragment key={i}>{node.value}</Fragment>;
  }
});
const lines = (all: Inline[][]) => all.map((line, i) => <Fragment key={i}>{i > 0 && <br />}{inline(line)}</Fragment>);

// Each part of an answer finds its own direction: a price or an English name in the first line does not turn the rest.
const answer = (words: string) => parseMarkdown(words).map((block, i) => {
  if (block.type === 'heading') {
    // The window's title is an h2.
    const Heading = block.level <= 2 ? 'h3' : 'h4';
    return <Heading key={i} dir="auto">{inline(block.children)}</Heading>;
  }
  if (block.type === 'list') {
    const items = block.items.map((item, n) => <li key={n}>{inline(item)}</li>);
    return block.ordered ? <ol key={i} dir="auto" start={block.start}>{items}</ol> : <ul key={i} dir="auto">{items}</ul>;
  }
  return <p key={i} dir="auto">{lines(block.lines)}</p>;
});

type Props = { message: Written; writing: boolean; notSent: boolean; waiting: boolean; words: Words };

/** One message. While an answer is being written, the ones above it are not drawn again. */
export const Message = memo(function Message({ message: { id, role, content }, writing, notSent, waiting, words }: Props) {
  const mine = role === 'user';
  const body = useMemo(() => (mine ? <p>{lines(parsePlain(content))}</p> : answer(content)), [mine, content]);
  // The message that got no answer is itself the button that sends it again, so it holds no links.
  if (notSent) return (
    <div className="say" data-mine>
      <button type="button" className="say-again" onClick={({ currentTarget }) => { currentTarget.closest<HTMLElement>('.chat-list')?.focus(); resend(id); }} disabled={waiting} aria-label={words.resendLabel(content)}>
        <span className="say-words" dir="auto">{content}</span>
        <span className="say-lost" aria-hidden="true"><CircleAlert /> {words.notSent}</span>
      </button>
    </div>
  );
  return (
    <div className="say" data-mine={mine || undefined} role={role === 'system' ? 'status' : undefined}>
      <div className="say-words" dir={mine ? 'auto' : undefined} aria-busy={writing || undefined}>{body}</div>
    </div>
  );
});
