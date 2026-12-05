// One product in the grant windows: image, name, code, the stepper and its error on the same row.
import { useState } from 'react';
import { Package } from 'lucide-react';
import { productCode } from '../../../../shared/productCode.mjs';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import GrantStepper from './GrantStepper.jsx';
import stepperStyles from './GrantStepper.module.css';
import styles from '../../../../store-manager-dashboard/src/pages/InventoryPage.module.css';

export default function GrantRow({ product, meta, caption, value, onChange, english, error, action }) {
  const [imageFailed, setImageFailed] = useState(false);
  const image = imageFailed ? null : resolveImageUrl(product.image);
  const errorId = `grant-problem-${product.id}`;
  const quantity = english ? 'Granted quantity' : 'الكمية الممنوحة';
  const stepper = (
    <GrantStepper
      product={product}
      english={english}
      label={caption ? quantity : `${quantity}: ${product.name}`}
      value={value}
      invalid={Boolean(error)}
      describedBy={error ? errorId : undefined}
      onChange={onChange}
    />
  );

  return (
    <article className={styles.modalItemRow}>
      <div className={styles.productCell}>
        {image
          ? <img className={styles.image} src={image} alt="" onError={() => setImageFailed(true)} />
          : <span className={styles.imagePlaceholder} aria-hidden="true"><Package size={22} /></span>}
        <div>
          <strong>{product.name}</strong>
          <div className={styles.modalProductMeta}>
            <small dir="ltr">{productCode(product.id)}</small>
            {meta}
          </div>
        </div>
      </div>
      <div className={styles.modalItemControls}>
        {caption ? <span className={styles.modalQtyLabel}>{quantity}{stepper}</span> : stepper}
        {action}
      </div>
      {error ? <p id={errorId} className={stepperStyles.rowProblem} role="alert">{error}</p> : null}
    </article>
  );
}
