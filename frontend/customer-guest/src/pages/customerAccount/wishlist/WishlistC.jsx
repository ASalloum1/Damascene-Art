// «المفضلة» variant C (#250 prototype): an editorial gallery. The first saved product
// is shown large, the rest in two columns beside it; a filled heart on each photo
// removes the product. Real API and shared wishlist state (useWishlistPage).
import { Heart, HeartCrack } from 'lucide-react';
import { EmptyState } from '../../../components/EmptyState.jsx';
import { LoadErrorCard } from '../../../components/LoadErrorCard.jsx';
import { PolicyLink } from '../../../components/PolicyLink.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { useToast } from '../../../components/toastContext.js';
import { formatMoney, useAccountLanguage } from '../format.js';
import { useWishlistPage } from './useWishlistPage.js';
import { WISHLIST_COPY, savedCount } from './wishlistCopy.js';
import '../accountSurface.css';
import styles from './WishlistC.module.css';

function Tile({ product, lang, feature, removing, disabled, onNavigate, onRemove }) {
  const copy = WISHLIST_COPY[lang];
  const link = { page: 'product', params: { productId: product.id }, onNavigate };
  return (
    <li className={`${styles.tile} ${feature ? styles.feature : ''}`} data-removing={removing ? 'true' : undefined}>
      <div className={styles.frame}>
        <PolicyLink {...link} className={styles.photoLink}>
          <span className={styles.visuallyHidden}>{copy.viewLabel(product.name)}</span>
          {product.image ? <img className={styles.photo} src={product.image} alt="" loading="lazy" /> : <span className={styles.photo} />}
        </PolicyLink>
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
        <PolicyLink {...link} className={styles.name}><bdi>{product.name}</bdi></PolicyLink>
        {/* A sold-out product stays saved, without its price (#375). */}
        {product.inStock ? (
          <p className={styles.price}>
            <bdi dir="ltr" className="tabular">{formatMoney(product.price, lang)}</bdi>
            {product.oldPrice ? (
              <s className={styles.oldPrice}>
                <span className={styles.visuallyHidden}>{copy.oldPrice}: </span>
                <bdi dir="ltr" className="tabular">{formatMoney(product.oldPrice, lang)}</bdi>
              </s>
            ) : null}
          </p>
        ) : null}
        {feature && product.cat ? <p className={styles.category}><bdi>{product.cat}</bdi></p> : null}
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
            {status === 'ready' && items.length > 0 ? `${savedCount(items.length, lang)} · ${copy.subtitle}` : copy.subtitle}
          </p>
        </header>

        {status === 'loading' ? (
          <div className={styles.skeletons} role="status" aria-label={copy.loading}>
            <Skeleton variant="card" count={3} />
          </div>
        ) : status === 'error' ? (
          <div className={styles.empty} role="alert"><EmptyState icon={HeartCrack} title={copy.errorTitle} description={live.error || copy.errorText} actionLabel={copy.retry} onAction={live.reload} /></div>
        ) : items.length === 0 ? (
          <div className={styles.empty}><EmptyState icon={Heart} title={copy.emptyTitle} description={copy.emptyText} actionLabel={copy.emptyAction} onAction={() => onNavigate?.('shop')} /></div>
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
