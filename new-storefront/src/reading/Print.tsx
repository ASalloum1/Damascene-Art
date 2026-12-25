import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { PageHead } from '../parts/States';
import type { Both, Part } from './words/part';
import '../styles/reading.css';

type Props = { tab: Both<string>; title: Both<string>; line?: Both<string>; parts: Part[] };

/** A page to read: its headings stand in one column and the text in the other, so the eye can go down the headings alone. */
export function Print({ tab, title, line, parts }: Props) {
  const { lang } = useLang();
  useTitle(tab[lang]);
  return (
    <div className="page read">
      <PageHead title={title[lang]}>{line?.[lang]}</PageHead>
      {parts.map((part) => (
        <section className="read-part" id={part.id} key={part.id} aria-labelledby={`${part.id}-title`}>
          <h2 id={`${part.id}-title`}>{part.title[lang]}</h2>
          <p dir="auto">{part.text[lang]}</p>
        </section>
      ))}
    </div>
  );
}
