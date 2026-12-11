// «المفضلة» variant B (#250 prototype): the saved products as rows to compare at a
// glance (photo, name, category, price, availability) with «عرض المنتج» and «إزالة».
// Real API and shared wishlist state (useWishlistPage); ?state= forces loading, empty or error.
import { useState } from 'react';
import { Heart, HeartCrack, Trash2 } from 'lucide-react';
import { Button } from '../../../components/Button.jsx';
import { EmptyState } from '../../../components/EmptyState.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { useToast } from '../../../components/toastContext.js';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { formatMoney, useAccountLanguage } from '../format.js';
import { useWishlistPage } from './useWishlistPage.js';
import { WISHLIST_COPY, savedCount } from './wishlistCopy.js';
import '../accountSurface.css';
import styles from './WishlistB.module.css';

export default function WishlistB({ onNavigate }) {
  const { lang, dir, theme } = useAccountLanguage();
  const copy = WISHLIST_COPY[lang];
  const { showToast } = useToast();
  const forced = usePrototypeState();
  const live = useWishlistPage();
  const [removeError, setRemoveError] = useState(false);
  const status = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : live.status;
  const items = forced === 'empty' ? [] : live.items;

  const remove = async (product) => {
    setRemoveError(false);
    if (await live.remove(product.id)) showToast({ message: copy.removed, type: 'success' });
    else setRemoveError(true);
  };
  const view = (product) => onNavigate?.('product', { productId: product.id });

  return (
    <div className="account-surface" lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        <header className={styles.head}>
          <div>
            <h1 className={styles.title}>{copy.title}</h1>
            <p className={styles.subtitle}>
              {status === 'ready' && items.length > 0 ? savedCount(items.length, lang) : copy.subtitle}
            </p>
          </div>
          {status === 'ready' && items.length > 0 ? (
            <Button variant="ghost" size="sm" className="account-outline" onClick={() => onNavigate?.('shop')}>
              {copy.keepBrowsing}
            </Button>
          ) : null}
        </header>

        {removeError ? <p className={styles.alert} role="alert">{copy.removeFailed}</p> : null}

        {status === 'loading' ? (
          <div className={styles.loading} role="status" aria-label={copy.loading}>
            <Skeleton variant="row" count={4} />
          </div>
        ) : status === 'error' ? (
          <div className={styles.panel}>
            <div className={styles.empty}><EmptyState icon={HeartCrack} title={copy.errorTitle} description={copy.errorText} actionLabel={copy.retry} onAction={live.reload} /></div>
          </div>
        ) : items.length === 0 ? (
          <div className={styles.panel}>
            <div className={styles.empty}><EmptyState icon={Heart} title={copy.emptyTitle} description={copy.emptyText} actionLabel={copy.emptyAction} onAction={() => onNavigate?.('shop')} /></div>
          </div>
        ) : (
          <ul className={styles.rows}>
            {items.map((product) => (
              <li key={product.id} className={styles.row} data-removing={live.removingId === product.id ? 'true' : undefined}>
                <button type="button" className={styles.thumbButton} onClick={() => view(product)} aria-label={copy.viewLabel(product.name)}>
                  {product.image ? <img className={styles.thumb} src={product.image} alt="" loading="lazy" /> : <span className={styles.thumb} />}
                </button>
                <div className={styles.info}>
                  <h2 className={styles.name}>
                    <button type="button" className={styles.nameLink} onClick={() => view(product)}>{product.name}</button>
                  </h2>
                  {product.cat ? <p className={styles.category}>{product.cat}</p> : null}
                  <p className={styles.stock} data-in-stock={product.inStock ? 'true' : 'false'}>
                    <span className={styles.stockDot} aria-hidden="true" />
                    {product.inStock ? copy.inStock : copy.outOfStock}
                  </p>
                </div>
                <p className={styles.price}>
                  <bdi className="tabular">{formatMoney(product.price, lang)}</bdi>
                  {product.oldPrice ? (
                    <s className={styles.oldPrice}>
                      <span className={styles.visuallyHidden}>{copy.oldPrice}: </span>
                      <bdi className="tabular">{formatMoney(product.oldPrice, lang)}</bdi>
                    </s>
                  ) : null}
                </p>
                <div className={styles.actions}>
                  <Button variant="outline" size="sm" className="account-outline" onClick={() => view(product)}>
                    {copy.view}
                  </Button>
                  <button
                    type="button"
                    className={styles.remove}
                    onClick={() => remove(product)}
                    disabled={live.removingId != null}
                    aria-label={copy.removeLabel(product.name)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    {copy.remove}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
