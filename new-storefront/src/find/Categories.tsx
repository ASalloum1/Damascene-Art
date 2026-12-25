import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { api, ApiError, shop, toPiece, type Category, type Piece } from '../lib/api';
import { counted, PIECES } from '../lib/count';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { usePageSurface, useSurface } from '../lib/surface';
import { useTitle } from '../lib/title';
import { NotFound } from '../pages/NotFound';
import { PieceItem } from '../parts/PieceCard';
import { PageHead } from '../parts/States';
import { Note } from './Note';
import { CATEGORY } from './words/category';
import '../styles/find.css';

type Kind = { category: Category; products: Piece[] };
const loadKind = (id: string): Promise<Kind> => api<{ data: { category: Category; products: Parameters<typeof toPiece>[0][] } }>(`/customers/categories/${id}/products`)
  .then(({ data }) => ({ category: data.category, products: data.products.map(toPiece) }));

function Trouble({ retry }: { retry: () => void }) {
  const { t, lang } = useLang();
  return <Note role="alert" title={CATEGORY[lang].errorTitle} actions={<button className="solid" onClick={retry}>{t('إعادة المحاولة', 'Try again')}</button>}>{CATEGORY[lang].errorText}</Note>;
}

/** The categories as the store ordered them, each with a few of its products. */
function Kinds() {
  const { lang } = useLang();
  const words = CATEGORY[lang];
  const { data: kinds, failed, retry } = useLoad('categories', shop.categories);
  const { data: pieces } = useLoad('pieces', shop.all);
  const pictures = useMemo(() => {
    const of = new Map<number, string[]>();
    for (const { category, images } of pieces ?? []) if (category && images[0]) of.set(category.id, [...(of.get(category.id) ?? []), images[0]]);
    return of;
  }, [pieces]);
  useTitle(words.categories);
  return (
    <div className="page seek-every">
      <PageHead title={words.categories}>{words.choose}</PageHead>
      {failed && !kinds ? <Trouble retry={retry} />
        : kinds?.length === 0 ? <Note title={words.noCategories} />
          : (
            <ul className="seek-kinds" aria-busy={!kinds}>
              {kinds ? kinds.map((kind) => (
                <li key={kind.id}>
                  <Link to={`/categories/${kind.id}`}>
                    <bdi>{nameOf(kind, lang)}</bdi>
                    <span className="seek-few">{pictures.get(kind.id)?.slice(0, 3).map((src) => <img key={src} src={src} alt="" width={1120} height={1400} loading="lazy" />)}</span>
                  </Link>
                </li>
              )) : Array.from({ length: 4 }, (_, i) => <li key={i} className="seek-kind-wait">{i === 0 && <span className="sr" role="status">{words.loading}</span>}</li>)}
            </ul>
          )}
    </div>
  );
}

function OneKind({ id, answer: { data, failed, retry } }: { id: string; answer: ReturnType<typeof useLoad<Kind>> }) {
  const { lang } = useLang();
  const words = CATEGORY[lang];
  // The name is often here before the products: the footer has asked for the categories.
  const { data: kinds } = useLoad('categories', shop.categories);
  const category = data?.category ?? kinds?.find((one) => String(one.id) === id);
  const name = category && nameOf(category, lang);
  useTitle(name ?? words.categories);
  const surface = useSurface(data?.products[0]?.images[0]);
  usePageSurface(surface);
  return (
    <div className="shop">
      <header className="shop-head">
        <h1>{name ? <bdi>{name}</bdi> : words.category}</h1>
        <p aria-live="polite">{data ? (data.products.length ? counted(data.products.length, lang, PIECES, ['product', 'products']) : '') : !failed && <span className="sr">{words.loading}</span>}</p>
        <Link className="quiet seek-all" to="/categories">{words.categories}</Link>
      </header>
      {failed && !data ? <Trouble retry={retry} />
        : data?.products.length === 0 ? <Note title={words.emptyTitle} actions={<Link className="solid" to="/shop">{words.shop}</Link>}>{words.emptyText}</Note>
          : (
            <section aria-labelledby="kind-products" aria-busy={!data}>
              <h2 className="sr" id="kind-products">{words.products}</h2>
              <ul className="grid">{data ? data.products.map((piece, i) => <PieceItem key={piece.id} piece={piece} eager={i < 4} />) : Array.from({ length: 8 }, (_, i) => <li key={i} className="card-wait" aria-hidden="true" />)}</ul>
            </section>
          )}
    </div>
  );
}

/** A category that was deleted, hidden or left empty has no page. */
function KindOrNothing({ id }: { id: string }) {
  const answer = useLoad(`category:${id}`, () => loadKind(id));
  return answer.error instanceof ApiError && answer.error.status === 404 ? <NotFound /> : <OneKind id={id} answer={answer} />;
}

export function Categories() {
  const { id } = useParams();
  if (id === undefined) return <Kinds />;
  return /^[1-9]\d*$/.test(id) ? <KindOrNothing id={id} /> : <NotFound />;
}
