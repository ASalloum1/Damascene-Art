// «المفضلة» variant C (#250 prototype): an editorial gallery. The first saved product
// is shown large, the rest in two columns beside it; a filled heart on each photo
// removes the product. Real API and shared wishlist state (useWishlistPage).
import { Heart } from 'lucide-react';
import { EmptyState } from '../../../components/EmptyState.jsx';
import { LoadErrorCard } from '../../../components/LoadErrorCard.jsx';
import { PageLink } from '../../../components/PageLink.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { shownErrorMessage } from '../../../utils/customerApi.js';
import { useToast } from '../../../components/toastContext.js';
import { useAccountLanguage } from '../format.js';
import { formatCurrency } from '../../../utils/currency.js';
import { useWishlistPage } from './useWishlistPage.js';
import { countWords } from '../../../../../shared/countWords.mjs';
import { WISHLIST_COPY } from './wishlistCopy.js';
import '../accountSurface.css';
import styles from './WishlistC.module.css';

function Tile({ product, lang, feature, removing, disabled, onNavigate, onRemove }) {
  const copy = WISHLIST_COPY[lang];
  const link = { page: 'product', params: { productId: product.id }, onNavigate };
  return (
    <li className={`${styles.tile} ${feature ? styles.feature : ''}`} data-removing={removing ? 'true' : undefined}>
      <div className={styles.frame}>
        <PageLink {...link} className={styles.photoLink}>
          <span className={styles.visuallyHidden}>{copy.viewLabel(product.name)}</span>
          {product.image ? <img className={styles.photo} src={product.image} alt="" loading="lazy" /> : <span className={styles.photo} />}
        </PageLink>
        <button
          type="button"
          className={styles.heart}
          onClick={onRemove}
          disabled={disabled}
          aria-label={copy.removeLabel(product.name)}
          title={copy.remove}
        >
          <Heart size={feature ? 20 : 18} fill="currentColor" aria-hidden="true" />
        </button>
        {!product.inStock ? <span className={styles.unavailable}>{copy.outOfStock}</span> : null}
      </div>
      <div className={styles.caption}>
        <PageLink {...link} className={styles.name}><bdi>{product.name}</bdi></PageLink>
        {/* A sold-out product stays saved, without its price (#375). */}
        {product.inStock ? (
          <p className={styles.price}>
            <bdi dir="ltr" className="tabular">{formatCurrency(product.price)}</bdi>
            {product.oldPrice ? (
              <s className={styles.oldPrice}>
                <span className={styles.visuallyHidden}>{copy.oldPrice}: </span>
                <bdi dir="ltr" className="tabular">{formatCurrency(product.oldPrice)}</bdi>
              </s>
            ) : null}
          </p>
        ) : null}
        {feature && product.cat ? <p className={styles.category}><bdi>{product.cat}</bdi></p> : null}
      </div>
    </li>
  );
}

/** Holds a tile's place while the list loads: the tile's own boxes, so its own height. */
function TileSkeleton({ feature }) {
  return (
    <li className={`${styles.tile} ${feature ? styles.feature : ''}`}>
      <div className={styles.frame}>
        <div className={`${styles.photoLink} ${styles.placeholder}`}>
          <span className={styles.photo} />
          <Skeleton variant="text" width="100%" height="100%" className={styles.photoBar} />
        </div>
      </div>
      <div className={styles.caption}>
        <div className={`${styles.name} ${styles.line}`}><Skeleton variant="text" width="60%" /></div>
        <div className={`${styles.price} ${styles.line}`}><Skeleton variant="text" width="35%" /></div>
        {feature ? <div className={`${styles.category} ${styles.line}`}><Skeleton variant="text" width="30%" /></div> : null}
      </div>
    </li>
  );
}

export default function WishlistC({ onNavigate }) {
  const { lang, dir, theme } = useAccountLanguage();
  const copy = WISHLIST_COPY[lang];
  const { showToast } = useToast();
  const live = useWishlistPage();
  const { status, items } = live;
  const [first, ...rest] = items;

  const remove = async (product) => {
    if (await live.remove(product.id)) showToast({ message: copy.removed, type: 'success' });
    else showToast({ message: copy.removeFailed, type: 'error' });
  };
  const tileProps = (product) => ({
    product,
    lang,
    removing: live.removingId === product.id,
    disabled: live.removingId != null,
    onNavigate,
    onRemove: () => remove(product),
  });

  return (
    <div className="account-surface" lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        <header className={styles.head}>
          <h1 className={styles.title}>{copy.title}</h1>
          <p className={styles.subtitle}>
            {status === 'ready' && items.length > 0 ? `${countWords('savedProduct', items.length, lang)} · ${copy.subtitle}` : copy.subtitle}
          </p>
        </header>

        {status === 'loading' ? (
          <div role="status" aria-label={copy.loading}>
            <div className={styles.gallery} aria-hidden="true">
              <ul className={styles.featureList}><TileSkeleton feature /></ul>
              <ul className={styles.rest}><TileSkeleton /><TileSkeleton /></ul>
            </div>
          </div>
        ) : status === 'error' ? (
          <LoadErrorCard title={copy.errorTitle} description={shownErrorMessage(live.error, { lang })} onRetry={live.reload} />
        ) : items.length === 0 ? (
          <EmptyState icon={Heart} title={copy.emptyTitle} description={copy.emptyText} actionLabel={copy.emptyAction} onAction={() => onNavigate?.('shop')} />
        ) : (
          <div className={styles.gallery} data-single={rest.length === 0 ? 'true' : undefined}>
            <ul className={styles.featureList}>
              <Tile key={first.id} feature {...tileProps(first)} />
            </ul>
            {rest.length ? (
              <ul className={styles.rest}>
                {rest.map((product) => <Tile key={product.id} {...tileProps(product)} />)}
              </ul>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
