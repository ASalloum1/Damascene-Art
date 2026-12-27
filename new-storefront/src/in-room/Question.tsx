import type { CSSProperties } from 'react';
import { useLang } from '../lib/lang';

/** The title stays a title: of a long description it shows the beginning. */
const beginning = (text: string) => {
  const line = text.trim().replace(/\s+/g, ' ').replace(/[.؟?،,]+$/, '');
  return line.length > 72 ? `${line.slice(0, 72).replace(/\s\S*$/, '')}…` : line;
};
/** How small its letters must be: by the length of the whole question, and by its longest word. */
const rootOf = (words: string) => Math.max(Math.sqrt(words.length), Math.max(...words.split(' ').map((one) => one.length)) * 0.62).toFixed(2);

/** The page's title is the customer's own question. What is not chosen yet is only carved, and takes its ink with the choice. `place`: the customer's words for it; `placed`: its photo is here. */
export function Question({ name, place, placed = false }: { name: string | null; place: string; placed?: boolean }) {
  const { t, lang } = useLang(), where = beginning(place);
  const product = name ?? t('المنتج', 'the product'), room = where || t('في بيتك', 'in your home');
  // The verb agrees with the product: صينية، علبة، فازة.
  const looks = name && /ة$/.test(name.trim().split(/\s+/)[0]) ? 'كيف تبدو' : 'كيف يبدو';
  const quoted = name && lang === 'en' ? `“${name}”` : product;
  return (
    <div className="rm-ask" style={{ '--root': rootOf(`${t(looks, 'How would look')} ${quoted} ${room}?`) } as CSSProperties}>
      <h1>
        <span>{t(looks, 'How would')} <bdi className={name ? undefined : 'carved'}>{quoted}</bdi>{lang === 'en' && ' look'}</span>{' '}
        <span><bdi className={where || placed ? undefined : 'carved'} dir={where ? 'auto' : undefined}>{room}</bdi>{t('؟', '?')}</span>
      </h1>
    </div>
  );
}
