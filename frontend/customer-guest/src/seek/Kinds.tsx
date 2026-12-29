import { Link, useParams } from 'react-router';
import { NotFound } from '../edges/NotFound';
import { useCategories, useCategory, type KindOfProducts } from '../find/useCategories';
import { CATEGORY } from '../find/words/category';
import { useLang } from '../lib/lang';
import { photoProps } from '../lib/picture';
import { surfaceStyle, usePageSurface, useSurface } from '../lib/surface';
import { Help } from '../parts/Help';
import { PieceItem } from '../parts/PieceCard';
import { Failed, Waiting } from '../parts/States';
import '../styles/seek.css';
import { KindsList } from './Search';

/** What the shop sells: one band for each kind, in the colour of its own products, with as many pictures as it has products. */
export function Kinds() {
  const { t, lang } = useLang(), words = CATEGORY[lang];
  const { state, kinds, problem, retry } = useCategories();
  return (
    <div className="easy">
      <header className="kd-head">
        <h1>{t('ماذا نبيع؟', 'What do we sell?')}</h1>
        <div><p>{t('اضغط على نوع لترى منتجاته وأسعارها.', 'Press a kind to see its products and their prices.')}</p><Link className="solid" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link></div>
      </header>
      {state === 'loading' && <div className="kd-plain"><Waiting text={words.loading} /></div>}
      {state === 'failed' && <div className="kd-plain"><Failed onRetry={retry}>{problem ?? words.errorText}</Failed></div>}
      {state === 'none' && <p className="kd-plain">{words.noCategories}</p>}
      {state === 'some' && <ul className="kd">{kinds.map((one) => <li key={one.id}><Band kind={one} /></li>)}</ul>}
      <Help />
    </div>
  );
}

function Band({ kind: { name, to, pictures: [first, ...rest], count } }: { kind: KindOfProducts }) {
  const surface = useSurface(first);
  return (
    <Link className="kd-band ground" to={to} style={surfaceStyle(surface)}>
      <span className="kd-words"><strong>{name}</strong>{count && <span>{count}</span>}</span>
      {first && <img className="kd-first" {...photoProps(first, '(max-width: 900px) 100vw, 34vw')} alt="" width={1120} height={1400} loading="lazy" style={surface ? { objectPosition: `${Math.round(surface.x * 100)}% ${Math.round(surface.y * 100)}%` } : undefined} />}
      {rest.length > 0 && <span className="kd-rest" aria-hidden="true">{rest.map((address) => <img key={address} {...photoProps(address, '110px')} alt="" width={112} height={140} loading="lazy" />)}</span>}
    </Link>
  );
}

/** One kind. Few products, so the first of them stands large. */
export const Kind = () => { const { id = '' } = useParams(); return <One key={id} id={id} />; };
function One({ id }: { id: string }) {
  const { t, lang } = useLang(), words = CATEGORY[lang];
  const { state, name, products, count, problem, retry } = useCategory(id);
  usePageSurface(useSurface(products[0]?.images[0]));
  if (state === 'missing') return <NotFound what="category" />;
  return (
    <div className="easy">
      <div className="sk">
        <header className="kd-name"><h1>{name ?? ' '}</h1><p role="status">{state === 'loading' ? words.loading : count}</p></header>
        {state === 'loading' && <Waiting text="" />}
        {state === 'failed' && <Failed onRetry={retry}>{problem ?? words.errorText}</Failed>}
        {state === 'none' && <div className="sk-none"><p>{t('لا يوجد منتج متوفر من هذا النوع الآن. نصنعه لك إن طلبته.', 'No product of this kind is available right now. We can make one for you.')}</p><Link className="solid" to="/custom-order">{t('اطلب منتجاً مخصصاً', 'Ask for a custom product')}</Link></div>}
        {state === 'some' && <ul className="grid kd-few" data-n={products.length}>{products.map((piece, i) => <PieceItem key={piece.id} piece={piece} eager={i < 3} />)}</ul>}
        <KindsList title={t('أنواع أخرى', 'Other kinds')} but={id} />
      </div>
      <Help />
    </div>
  );
}
