import { Link, useParams } from 'react-router';
import { useLang } from '../lib/lang';
import { usePageSurface, useSurface } from '../lib/surface';
import { NotFound } from '../pages/NotFound';
import { PieceItem } from '../parts/PieceCard';
import { PageHead } from '../parts/States';
import { Note } from './Note';
import { useCategories, useCategory } from './useCategories';
import { CATEGORY } from './words/category';
import '../styles/find.css';

function Trouble({ retry }: { retry: () => void }) {
  const { lang } = useLang();
  const words = CATEGORY[lang];
  return <Note role="alert" title={words.errorTitle} actions={<button className="solid" onClick={retry}>{words.retry}</button>}>{words.errorText}</Note>;
}

/** The categories as the store ordered them, each with a few of its products. */
function Kinds() {
  const { lang } = useLang();
  const words = CATEGORY[lang];
  const { state, retry, kinds } = useCategories();
  return (
    <div className="page seek-every">
      <PageHead title={words.categories}>{words.choose}</PageHead>
      {state === 'failed' ? <Trouble retry={retry} />
        : state === 'none' ? <Note title={words.noCategories} />
          : (
            <ul className="seek-kinds" aria-busy={state === 'loading'}>
              {state === 'some' ? kinds.map(({ id, name, to, pictures }) => (
                <li key={id}><Link to={to}><bdi>{name}</bdi><span className="seek-few">{pictures.slice(0, 3).map((src) => <img key={src} src={src} alt="" width={1120} height={1400} loading="lazy" />)}</span></Link></li>
              )) : Array.from({ length: 4 }, (_, i) => <li key={i} className="seek-kind-wait">{i === 0 && <span className="sr" role="status">{words.loading}</span>}</li>)}
            </ul>
          )}
    </div>
  );
}

function OneKind({ id }: { id: string }) {
  const { lang } = useLang();
  const words = CATEGORY[lang];
  const { state, retry, name, products, count } = useCategory(id);
  const surface = useSurface(products[0]?.images[0]);
  usePageSurface(surface);
  if (state === 'missing') return <NotFound />;
  return (
    <div className="shop">
      <header className="shop-head">
        <h1>{name ? <bdi>{name}</bdi> : words.category}</h1>
        <p aria-live="polite">{count || (state === 'loading' && <span className="sr">{words.loading}</span>)}</p>
        <Link className="quiet seek-all" to="/categories">{words.categories}</Link>
      </header>
      {state === 'failed' ? <Trouble retry={retry} />
        : state === 'none' ? <Note title={words.emptyTitle} actions={<Link className="solid" to="/shop">{words.shop}</Link>}>{words.emptyText}</Note>
          : (
            <section aria-labelledby="kind-products" aria-busy={state === 'loading'}>
              <h2 className="sr" id="kind-products">{words.products}</h2>
              <ul className="grid">{state === 'some' ? products.map((piece, i) => <PieceItem key={piece.id} piece={piece} eager={i < 4} />) : Array.from({ length: 8 }, (_, i) => <li key={i} className="card-wait" aria-hidden="true" />)}</ul>
            </section>
          )}
    </div>
  );
}

export function Categories() {
  const { id } = useParams();
  return id === undefined ? <Kinds /> : <OneKind key={id} id={id} />;
}
