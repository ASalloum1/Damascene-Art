import { PageHead } from '../parts/States';
import { useReading } from './useReading';
import '../styles/reading.css';

/** A page to read: its headings stand in one column and the text in the other, so the eye can go down the headings alone. */
export function Print({ page, parts }: { page: Parameters<typeof useReading>[0]; parts: Parameters<typeof useReading>[1] }) {
  const { title, texts } = useReading(page, parts);
  return (
    <div className="page read">
      <PageHead title={title} />
      {texts.map(({ id, title: name, text }) => (
        <section className="read-part" id={id} key={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
          <h2 id={`${id}-title`}>{name}</h2>
          <p dir="auto">{text}</p>
        </section>
      ))}
    </div>
  );
}
