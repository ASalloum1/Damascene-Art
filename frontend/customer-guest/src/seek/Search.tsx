import { ImageUp, Search as Glass } from 'lucide-react';
import { useId, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { countWords } from '@shared/countWords.mjs';
import { useSearch } from '../find/useSearch';
import { SEARCH } from '../find/words/search';
import { shop } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Help } from '../parts/Help';
import { PieceItem } from '../parts/PieceCard';
import { Failed, Waiting } from '../parts/States';
import '../styles/seek.css';

/** The word a customer looks for is the title of the page: carved while it is only asked, in ink when the shop has it. */
export function Search() {
  const { t, lang } = useLang(), words = SEARCH[lang], id = useId();
  const { input, field, ...search } = useSearch(), { state, asked, found } = search;
  const has = state === 'some' && field.value.trim() === asked;
  return (
    <div className="easy">
      <div className="sk">
        <form role="search" onSubmit={search.send} className="sk-form">
          <h1><label htmlFor={id}>{t('عمّ تبحث؟', 'What are you looking for?')}</label></h1>
          <div className="sk-field" style={{ '--n': Math.max(9, field.value.length + 1) } as CSSProperties}>
            <input ref={input} {...field} id={id} aria-label={undefined} placeholder={t('اكتب هنا، مثلاً: صندوق صدف', 'Write here, for example: shell box')} data-has={has || undefined} />
            {search.canClear && <button type="button" className="link" onClick={search.clear}>{words.clear}</button>}
          </div>
          <p className="sk-do"><button className="solid"><Glass aria-hidden /> {words.submit}</button><Link className="outline" to="/visual-search"><ImageUp aria-hidden /> {t('ابحث بصورة', 'Search with a photo')}</Link></p>
        </form>
        <p className="sk-said" role="status">{search.said}</p>
        {state === 'loading' && <Waiting text="" />}
        {state === 'failed' && <Failed onRetry={search.retry}>{words.errorTitle}. {search.problem ?? words.errorText}</Failed>}
        {state === 'some' && <ul className="grid">{found.map((piece, i) => <PieceItem key={piece.id} piece={piece} eager={i < 4} />)}</ul>}
        {state === 'none' && (
          <div className="sk-none">
            <p>{t('نصنع أيضاً ما لا تجده هنا: صف لنا ما تريد، ونخبرك بالسعر قبل أن تلتزم بشيء.', 'We also make what you do not find here. Describe what you want, and we tell you the price before you commit to anything.')}</p>
            <Link className="outline" to="/custom-order">{t('اطلب منتجاً مخصصاً', 'Ask for a custom product')}</Link>
          </div>
        )}
        {(state === 'idle' || state === 'none') && <KindsList title={state === 'none' ? t('أو اختر مما عندنا', 'Or choose from what we have') : t('أو اختر نوعاً', 'Or choose a kind')} />}
      </div>
      <Help about={state === 'none' ? t(`أبحث عن: ${asked}`, `I am looking for: ${asked}`) : undefined}>{state === 'none' ? t('لم تجد ما تريد؟ اسألنا عنه، فقد نعرف منتجاً يشبهه.', 'Did not find it? Ask us: we may know a product like it.') : undefined}</Help>
    </div>
  );
}

/** What the shop sells, as a list to press. `but`: the kind that is open already. */
export function KindsList({ title, but }: { title: string; but?: string }) {
  const { lang } = useLang(), id = useId();
  const { data } = useLoad('categories', shop.categories), kinds = data?.filter((one) => String(one.id) !== but);
  if (!kinds?.length) return null;
  return (
    <nav className="sk-kinds" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul>{kinds.map((one) => <li key={one.id}><Link className="spot" to={`/categories/${one.id}`}><strong>{nameOf(one, lang)}</strong>{one.products_count ? <span>{countWords('product', one.products_count, lang)}</span> : null}</Link></li>)}</ul>
    </nav>
  );
}
