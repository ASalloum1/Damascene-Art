import { PenLine } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Stars } from '../parts/Stars';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import '../styles/account-pages.css';
import '../styles/my-reviews.css';
import { ReviewState } from './ReviewState';
import type { ReviewFacts } from './reviewFacts';
import { useReviewsPage } from './useReviewsPage';
import { MY_REVIEWS as WORDS } from './words/reviews';

/** Everything the customer rated, each on the paper it has in the shop, with what only they may know: where it stands. */
export function MyReviews() {
  const { t } = useLang();
  const { state, retry, products, store } = useReviewsPage();
  const toShop = <Link className="outline" to="/shop">{t(...WORDS.shop)}</Link>, toOrders = <Link className="outline" to="/orders">{t(...WORDS.orders)}</Link>;
  return (
    <div className="page acct-page">
      <PageHead title={t(...WORDS.title)}>{t(...WORDS.subtitle)}</PageHead>
      {state === 'loading' ? <Waiting /> : state === 'failed' ? <Failed onRetry={retry}><strong>{t(...WORDS.error)}</strong><br />{t(...WORDS.errorBody)}</Failed>
        : state === 'none' ? <Empty action={<div className="rated-ways">{toOrders} {toShop}</div>}><strong>{t(...WORDS.emptyAll)}</strong><p>{t(...WORDS.emptyAllBody)}</p></Empty>
        : (
          <div className="rated">
            <Group id="rated-products" title={t(...WORDS.products)} count={products.length} empty={<Empty action={toShop}><strong>{t(...WORDS.noProducts)}</strong><p>{t(...WORDS.noProductsBody)}</p></Empty>}>
              {products.map((review) => (
                <li key={review.key}>
                  <article className="sheet rated-product" data-bare={!review.picture || undefined}>
                    {review.picture && <img src={review.picture} alt="" width={112} height={140} loading="lazy" onError={(event) => { event.currentTarget.dataset.gone = ''; }} />}
                    <div><h3><bdi>{review.name}</bdi></h3><Body review={review} />{review.change && <Link className="quiet" to={review.change} aria-label={review.changeLabel}><PenLine aria-hidden /> {t(...WORDS.editProduct)}</Link>}</div>
                  </article>
                </li>
              ))}
            </Group>
            <Group id="rated-store" title={t(...WORDS.store)} count={store.length} empty={<Empty action={toOrders}><strong>{t(...WORDS.noStore)}</strong><p>{t(...WORDS.noStoreBody)}</p></Empty>}>
              {store.map((review) => <li key={review.key}><article className="sheet"><div><h3>{review.name}</h3><Body review={review} />{review.order && <Link className="link" to={review.order.to} aria-label={review.order.label}>{t(...WORDS.viewOrder)}</Link>}</div></article></li>)}
            </Group>
          </div>
        )}
    </div>
  );
}

function Group({ id, title, count, empty, children }: { id: string; title: string; count: number; empty: ReactNode; children: ReactNode }) {
  return <section aria-labelledby={id}><h2 id={id}>{title}{count > 0 && <> <small>{count}</small></>}</h2>{count ? <ul>{children}</ul> : empty}</section>;
}

function Body({ review: { stars, status, statusText, text, sent, note, reply } }: { review: ReviewFacts }) {
  const { t } = useLang();
  const [before, after] = t(...WORDS.reply).split('{store}');
  return (
    <>
      <p className="own-state"><Stars value={stars} /> <ReviewState status={status} text={statusText} /></p>
      {text ? <p className="own-text" dir="auto">{text}</p> : <p>{t(...WORDS.noText)}</p>}
      {sent && <time dateTime={sent.iso}>{sent.text}</time>}
      {note && <p className="own-note">{note}</p>}
      {reply && (
        <div className="sheet-reply">
          <p><span>{before}<bdi lang="en" translate="no">Damascene Art</bdi>{after}</span> {reply.at && <time dateTime={reply.at.iso}>{reply.at.text}</time>}</p>
          <p dir="auto">{reply.text}</p>
        </div>
      )}
    </>
  );
}
