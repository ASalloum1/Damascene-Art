// The product lines and quantities of both request types (spec #245), ported from the
// approved prototype (#244, 59788eac; owner's screenshot 2): a product button that opens
// the product list instead of a <select>, and the lines as the review step lists them.
// A wholesale request («طلب جملة», #259) labels the product's text «ملاحظة على هذا المنتج»,
// asks for 2 of each product and says so in a note above the lines.

import TruncatedValue from '../../../../shared/TruncatedValue.jsx';
import { useId, useRef, useState } from 'react';
import { ChevronDown, Info, PenLine, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/Button.jsx';
import { InputField } from '../../components/InputField.jsx';
import { QuantityStepper } from './FormParts.jsx';
import ProductPickerDialog from './ProductPickerDialog.jsx';
import { MAX_LINES, minPerProduct, newRequestLine, useLoadOnce } from './requestLines.js';
import styles from './customOrder.module.css';
import own from './RequestLines.module.css';

const lineProduct = (line) => (line.choice === 'product' ? line.product : null);
/** A line's product name in the interface language, or «أخرى». */
const lineName = (t, line) => {
  const product = lineProduct(line);
  return product ? t.productName(product) : t.otherProduct;
};

/** The line's product button: a prompt before a choice, then the choice and «تغيير». */
function ProductButton({ t, line, labelId, error, disabled, onOpen }) {
  const valueId = useId();
  const product = lineProduct(line);
  let thumb;
  let name;
  let meta = null;
  if (product) {
    thumb = <img className={own.thumb} src={product.image} alt="" width="44" height="44" />;
    name = t.productName(product);
    meta = product.inStock ? <bdi dir="ltr">{t.price(product.price)}</bdi> : t.unavailableNow;
  } else if (line.choice === 'other') {
    thumb = <span className={own.otherThumb} aria-hidden="true"><PenLine size={18} /></span>;
    name = t.otherProduct;
    meta = t.lineOtherBody;
  }

  return (
    <button
      type="button"
      className={`${own.productButton} ${error ? own.productButtonInvalid : ''}`}
      data-empty={line.choice ? undefined : ''}
      aria-haspopup="dialog"
      aria-labelledby={`${labelId} ${valueId}`}
      aria-invalid={error ? true : undefined}
      disabled={disabled}
      onClick={onOpen}
    >
      {line.choice ? (
        <>
          {thumb}
          <span id={valueId} className={own.productText}>
            <span className={own.productName}>{product ? <TruncatedValue>{name}</TruncatedValue> : name}</span>
            {meta ? <span className={own.productMeta}>{meta}</span> : null}
          </span>
          <span className={own.change}>{t.lineProductChange}</span>
        </>
      ) : (
        <>
          <span id={valueId} className={own.placeholder}>{line.asked?.status === 'loading' ? t.lineProductLoading : t.lineProductChoose}</span>
          <ChevronDown size={18} aria-hidden="true" className={own.chevron} />
        </>
      )}
    </button>
  );
}

function LineEditor({ t, type, line, index, canRemove, errors, disabled, onChange, onRemove, onOpenPicker }) {
  const labelId = useId();
  const quantityId = useId();
  const productError = errors[`${line.key}.product`];
  const quantityError = errors[`${line.key}.quantity`];
  const descriptionError = errors[`${line.key}.description`];
  const other = line.choice === 'other';
  const custom = type === 'custom';

  return (
    <li className={own.line} data-line={line.key}>
      <div className={own.lineHead}>
        <h3 className={own.lineTitle}>{t.lineLabel(index)}</h3>
        {canRemove ? (
          <Button variant="ghost" size="sm" icon={Trash2} onClick={onRemove} ariaLabel={t.removeLineLabel(index)} disabled={disabled}>
            {t.removeLine}
          </Button>
        ) : null}
      </div>
      <div className={own.lineGrid}>
        <div className={own.field}>
          <span id={labelId} className={own.label}>
            {t.lineProduct}
            <span className={own.required} aria-hidden="true"> *</span>
          </span>
          <ProductButton t={t} line={line} labelId={labelId} error={productError} disabled={disabled} onOpen={onOpenPicker} />
          {productError ? <span className={styles.fieldError} role="alert">{productError}</span> : null}
        </div>
        <div className={own.field}>
          <label htmlFor={quantityId} className={own.label}>
            {t.lineQuantity}
            <span className={own.required} aria-hidden="true"> *</span>
          </label>
          <QuantityStepper
            id={quantityId}
            className={own.quantity}
            t={t}
            min={minPerProduct(type)}
            value={line.quantity}
            onChange={(quantity) => onChange({ quantity }, 'quantity')}
            invalid={Boolean(quantityError)}
            disabled={disabled}
          />
          {quantityError ? <span className={styles.fieldError} role="alert">{quantityError}</span> : null}
        </div>
      </div>
      <InputField
        name={`${line.key}-description`}
        label={custom ? t.lineDescribeCustom : t.lineNoteWholesale}
        placeholder={other ? t.lineDescribeOtherPlaceholder : custom ? t.lineDescribeCustomPlaceholder : t.lineNoteWholesalePlaceholder}
        textarea={custom || other}
        rows={3}
        required={other}
        value={line.description}
        onChange={(event) => onChange({ description: event.target.value }, 'description')}
        error={descriptionError}
        disabled={disabled}
      />
    </li>
  );
}

/**
 * The lines step. Step 2's product button sits under the type cards: the second click
 * of a double click on a card (click count 2) does not open the product list.
 * @param catalog from useCatalogProducts: `{ status, products, load }`
 */
export function RequestLinesEditor({ t, type, lines, errors, disabled, setLines, clearErrors, catalog }) {
  const [pickingKey, setPickingKey] = useState(null);
  const listRef = useRef(null);
  const total = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  const picking = lines.find((line) => line.key === pickingKey) ?? null;
  useLoadOnce(Boolean(picking), catalog.status, catalog.load);

  const takenBy = new Map();
  lines.forEach((line, index) => {
    if (line.key !== pickingKey && line.choice === 'product') takenBy.set(line.product_id, index + 1);
  });

  const updateLine = (key, fields, name) => {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...fields } : line)));
    clearErrors([`${key}.${name}`]);
  };
  const removeLine = (key) => {
    setLines((current) => current.filter((line) => line.key !== key));
    clearErrors([`${key}.product`, `${key}.quantity`, `${key}.description`]);
  };
  const addLine = () => setLines((current) => (current.length >= MAX_LINES ? current : [...current, newRequestLine({}, type)]));

  const pick = (choice) => {
    const key = pickingKey;
    updateLine(key, { product_id: null, product: null, ...choice }, 'product');
    if (choice.choice !== 'other') clearErrors([`${key}.description`]);
    setPickingKey(null);
    // «أخرى» makes the description required: take the customer there once the list closes.
    if (choice.choice === 'other') {
      window.requestAnimationFrame(() => {
        listRef.current?.querySelector(`[name="${key}-description"]`)?.focus();
      });
    }
  };

  return (
    <div className={own.block}>
      {type === 'wholesale' ? (
        <>
          <p className={styles.sectionHint}>{t.wholesaleAudience}</p>
          <p className={own.note} role="note">
            <Info size={16} aria-hidden="true" />
            <span>{t.wholesaleMinNote(minPerProduct('wholesale'))}</span>
          </p>
        </>
      ) : null}
      <ol ref={listRef} className={own.lines}>
        {lines.map((line, index) => (
          <LineEditor
            key={line.key}
            t={t}
            type={type}
            line={line}
            index={index + 1}
            canRemove={lines.length > 1}
            errors={errors}
            disabled={disabled}
            onChange={(fields, name) => updateLine(line.key, fields, name)}
            onRemove={() => removeLine(line.key)}
            onOpenPicker={(event) => {
              if (event.detail <= 1) setPickingKey(line.key);
            }}
          />
        ))}
      </ol>
      <div className={own.foot}>
        <Button variant="outline" size="sm" icon={Plus} className={styles.readableOutline} onClick={addLine} disabled={disabled || lines.length >= MAX_LINES}>
          {t.addLine}
        </Button>
        <span className={own.total}>{t.linesTotal(total)}</span>
      </div>
      <ProductPickerDialog
        t={t}
        catalog={catalog}
        open={Boolean(picking)}
        current={picking}
        takenBy={takenBy}
        onPick={pick}
        onClose={() => setPickingKey(null)}
      />
    </div>
  );
}

/** The lines as the review step lists them. */
export function ReviewLines({ t, lines }) {
  const total = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  return (
    <>
      <ul className={own.reviewLines}>
        {lines.map((line) => {
          const product = lineProduct(line);
          return (
            <li key={line.key}>
              {product ? (
                <img className={own.reviewThumb} src={product.image} alt="" width="40" height="40" />
              ) : (
                <span className={own.reviewOtherThumb} aria-hidden="true"><PenLine size={16} /></span>
              )}
              <span className={own.reviewName}>
                <span>{product ? <bdi>{lineName(t, line)}</bdi> : lineName(t, line)}</span>
                {line.description ? <small dir="auto">{line.description}</small> : null}
              </span>
              <span className={own.reviewQty}>{`× ${line.quantity}`}</span>
            </li>
          );
        })}
      </ul>
      <p className={own.reviewTotal}>{t.linesTotal(total)}</p>
    </>
  );
}
